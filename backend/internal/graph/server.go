package graph

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"runtime/debug"

	"github.com/99designs/gqlgen/graphql"
	"github.com/99designs/gqlgen/graphql/handler"
	"github.com/99designs/gqlgen/graphql/handler/extension"
	"github.com/99designs/gqlgen/graphql/handler/lru"
	"github.com/99designs/gqlgen/graphql/handler/transport"
	"github.com/vektah/gqlparser/v2/ast"
	"github.com/vektah/gqlparser/v2/gqlerror"

	"github.com/steph-dm/MyUta/backend/internal/apperror"
	"github.com/steph-dm/MyUta/backend/internal/auth"
	"github.com/steph-dm/MyUta/backend/internal/config"
	"github.com/steph-dm/MyUta/backend/internal/graph/model"
	"github.com/steph-dm/MyUta/backend/internal/middleware"
	"github.com/steph-dm/MyUta/backend/internal/service"
	"github.com/steph-dm/MyUta/backend/internal/storage"
)

const (
	maxComplexity         = 2000
	maxDepth              = 10
	maxRootFields         = 15
	maxMutationFields     = 1
	maxExpandedSelections = 1000
)

// NewHandler builds the GraphQL HTTP handler: POST (JSON) and multipart
// uploads only, query cache, limits, @auth directive and error presenter.
func NewHandler(services *service.Services, introspection bool) http.Handler {
	cfg := Config{Resolvers: &Resolver{Services: services}}
	cfg.Directives.Auth = func(ctx context.Context, _ any, next graphql.Resolver) (any, error) {
		if _, ok := auth.FromContext(ctx); !ok {
			return nil, apperror.Unauthenticated()
		}
		return next(ctx)
	}
	setComplexity(&cfg.Complexity)

	srv := handler.New(NewExecutableSchema(cfg))
	// No GET transport: queries over GET could be triggered cross-site.
	srv.AddTransport(transport.Options{})
	srv.AddTransport(transport.POST{})
	srv.AddTransport(transport.MultipartForm{
		MaxUploadSize: config.MaxUploadBytes + 64<<10,
		MaxMemory:     config.MaxUploadBytes,
	})
	srv.SetQueryCache(lru.New[*ast.QueryDocument](1000))
	if introspection {
		srv.Use(extension.Introspection{})
	}
	// Run Limits before FixedComplexityLimit so fragment-expansion bombs are
	// rejected in O(AST) before gqlgen walks expanded selections.
	srv.Use(Limits{})
	srv.Use(extension.FixedComplexityLimit(maxComplexity))
	srv.AroundOperations(func(ctx context.Context, next graphql.OperationHandler) graphql.ResponseHandler {
		if oc := graphql.GetOperationContext(ctx); oc != nil {
			name := oc.OperationName
			if name == "" && oc.Operation != nil {
				name = oc.Operation.Name
			}
			middleware.Access(ctx).SetOperation(name)
		}
		return next(ctx)
	})
	srv.SetErrorPresenter(ErrorPresenter)
	srv.SetRecoverFunc(func(ctx context.Context, p any) error {
		middleware.LoggerFromContext(ctx).Error("panic in resolver", "panic", fmt.Sprint(p), "stack", string(debug.Stack()))
		return errors.New("internal panic")
	})
	return srv
}

// setComplexity makes list fields cost "page size x child cost".
func setComplexity(c *ComplexityRoot) {
	pageCost := func(limit *int, def, child int) int {
		n := def
		if limit != nil && *limit > 0 {
			n = *limit
		}
		return 1 + n*child
	}
	c.Query.Reviews = func(child int, _ *model.ReviewFilter, _ *model.ReviewSort, limit, _ *int) int {
		return pageCost(limit, 20, child)
	}
	c.Query.Songs = func(child int, _ *model.SongFilter, _ *model.SongSort, limit, _ *int) int {
		return pageCost(limit, 50, child)
	}
	c.Query.Artists = func(child int, _ *model.ArtistFilter, _ *model.ArtistSort, limit, _ *int) int {
		return pageCost(limit, 50, child)
	}
	list := func(n int) func(int) int { return func(child int) int { return 1 + n*child } }
	c.Query.MyFavoriteSongs = list(20)
	c.Query.MyFavoriteArtists = list(20)
	c.Artist.Songs = list(10)
	c.Song.Reviews = list(10)
}

// ErrorPresenter shows application errors and gqlgen's own validation/parse
// errors; everything else is logged and masked.
func ErrorPresenter(ctx context.Context, err error) *gqlerror.Error {
	acc := middleware.Access(ctx)
	if appErr, ok := errors.AsType[*apperror.AppError](err); ok {
		acc.AddErrorCode(string(appErr.Code))
		return &gqlerror.Error{Message: appErr.Message, Path: graphql.GetPath(ctx), Extensions: appErr.Extensions()}
	}
	if errors.Is(err, storage.ErrNotFound) {
		acc.AddErrorCode(string(apperror.CodeNotFound))
		return &gqlerror.Error{Message: "Not found", Path: graphql.GetPath(ctx), Extensions: map[string]any{"code": string(apperror.CodeNotFound)}}
	}
	if errors.Is(err, storage.ErrUnavailable) {
		acc.AddErrorCode(string(apperror.CodeUnavailable))
		u := apperror.Unavailable()
		return &gqlerror.Error{Message: u.Message, Path: graphql.GetPath(ctx), Extensions: u.Extensions()}
	}
	if mbe, ok := errors.AsType[*http.MaxBytesError](err); ok {
		e := apperror.TooLarge(mbe.Limit)
		acc.AddErrorCode(string(e.Code))
		return &gqlerror.Error{Message: e.Message, Extensions: e.Extensions()}
	}
	// Produced by gqlgen/gqlparser (syntax, validation, variable coercion).
	// Resolver errors always arrive wrapped, so they never match here.
	if gqlErr, ok := errors.AsType[*gqlerror.Error](err); ok && gqlErr.Unwrap() == nil {
		if gqlErr.Extensions == nil {
			gqlErr.Extensions = map[string]any{}
		}
		if _, has := gqlErr.Extensions["code"]; !has {
			gqlErr.Extensions["code"] = "GRAPHQL_VALIDATION_FAILED"
		}
		acc.AddErrorCode(fmt.Sprint(gqlErr.Extensions["code"]))
		return gqlErr
	}
	acc.AddErrorCode(string(apperror.CodeInternal))
	middleware.LoggerFromContext(ctx).Error("internal error", "error", err, "path", graphql.GetPath(ctx).String())
	return &gqlerror.Error{
		Message: "Internal server error", Path: graphql.GetPath(ctx),
		Extensions: map[string]any{"code": string(apperror.CodeInternal)},
	}
}

// Limits rejects documents that are too deep or select too many root fields
// (aliases make one request do many things).
type Limits struct{}

var (
	_ graphql.HandlerExtension        = Limits{}
	_ graphql.OperationContextMutator = Limits{}
)

func (Limits) ExtensionName() string                     { return "Limits" }
func (Limits) Validate(_ graphql.ExecutableSchema) error { return nil }

func (Limits) MutateOperationContext(_ context.Context, oc *graphql.OperationContext) *gqlerror.Error {
	if oc == nil || oc.Operation == nil {
		return nil
	}
	ec := &expansionCounter{memo: map[string]int{}, active: map[string]bool{}}
	if n := ec.count(oc.Operation.SelectionSet); n > maxExpandedSelections {
		return limitError(apperror.ReasonTooManyFields, fmt.Sprintf("operation expands to too many selections; the maximum is %d", maxExpandedSelections))
	}
	limit := maxRootFields
	if oc.Operation.Operation == ast.Mutation {
		limit = maxMutationFields
	}
	fc := &fieldCounter{memo: map[string]int{}, active: map[string]bool{}}
	if n := fc.count(oc.Operation.SelectionSet, limit); n > limit {
		return limitError(apperror.ReasonTooManyFields, fmt.Sprintf("operation selects %d root fields; the maximum is %d", n, limit))
	}
	dc := &depthCounter{memo: map[string]int{}, active: map[string]bool{}}
	if d := dc.depth(oc.Operation.SelectionSet); d > maxDepth {
		return limitError(apperror.ReasonQueryTooDeep, fmt.Sprintf("query depth %d exceeds the maximum of %d", d, maxDepth))
	}
	return nil
}

// expansionCounter bounds the total expanded AST selections (including nested
// fields, __typename and fragment spreads) in linear time with memoization so
// diamond fragment bombs cannot reach gqlgen's complexity or field collectors.
type expansionCounter struct {
	memo   map[string]int
	active map[string]bool
}

func (ec *expansionCounter) count(set ast.SelectionSet) int {
	total := 0
	for _, sel := range set {
		switch s := sel.(type) {
		case *ast.Field:
			total += 1 + ec.count(s.SelectionSet)
		case *ast.InlineFragment:
			total += 1 + ec.count(s.SelectionSet)
		case *ast.FragmentSpread:
			total++
			if s.Definition != nil {
				total += ec.fragment(s.Definition)
			}
		}
		if total > maxExpandedSelections {
			return maxExpandedSelections + 1
		}
	}
	return total
}

func (ec *expansionCounter) fragment(def *ast.FragmentDefinition) int {
	if n, ok := ec.memo[def.Name]; ok {
		return n
	}
	if ec.active[def.Name] {
		return maxExpandedSelections + 1
	}
	ec.active[def.Name] = true
	n := ec.count(def.SelectionSet)
	delete(ec.active, def.Name)
	ec.memo[def.Name] = n
	return n
}

// fieldCounter counts effective root fields with fragment memoization so an
// acyclic diamond fragment DAG is evaluated in linear time rather than 2^N.
type fieldCounter struct {
	memo   map[string]int
	active map[string]bool
}

func (fc *fieldCounter) count(set ast.SelectionSet, limit int) int {
	total := 0
	for _, sel := range set {
		switch s := sel.(type) {
		case *ast.Field:
			// Unaliased __typename is injected by GraphQL clients (Apollo); aliased
			// __typename counts as a root field so alias floods cannot bypass limits.
			if s.Name == "__typename" && s.Alias == "__typename" {
				continue
			}
			total++
		case *ast.InlineFragment:
			total += fc.count(s.SelectionSet, limit)
		case *ast.FragmentSpread:
			if s.Definition != nil {
				total += fc.fragment(s.Definition, limit)
			}
		}
		if total > limit {
			return limit + 1
		}
	}
	return total
}

func (fc *fieldCounter) fragment(def *ast.FragmentDefinition, limit int) int {
	if n, ok := fc.memo[def.Name]; ok {
		return n
	}
	if fc.active[def.Name] {
		return limit + 1
	}
	fc.active[def.Name] = true
	n := fc.count(def.SelectionSet, limit)
	delete(fc.active, def.Name)
	fc.memo[def.Name] = n
	return n
}

func limitError(reason apperror.Reason, msg string) *gqlerror.Error {
	e := gqlerror.Errorf("%s", msg)
	e.Extensions = map[string]any{"code": string(apperror.CodeBadInput), "reason": string(reason)}
	return e
}

// depthCounter computes maximum selection depth with fragment memoization so
// acyclic diamond fragment DAGs run in linear time.
type depthCounter struct {
	memo   map[string]int
	active map[string]bool
}

func (dc *depthCounter) depth(set ast.SelectionSet) int {
	maxD := 0
	for _, sel := range set {
		d := 0
		switch s := sel.(type) {
		case *ast.Field:
			if s.Name == "__typename" && s.Alias == "__typename" {
				continue
			}
			d = 1 + dc.depth(s.SelectionSet)
		case *ast.InlineFragment:
			d = dc.depth(s.SelectionSet)
		case *ast.FragmentSpread:
			if s.Definition != nil {
				d = dc.fragment(s.Definition)
			}
		}
		maxD = max(maxD, d)
		if maxD > maxDepth {
			return maxDepth + 1
		}
	}
	return maxD
}

func (dc *depthCounter) fragment(def *ast.FragmentDefinition) int {
	if d, ok := dc.memo[def.Name]; ok {
		return d
	}
	if dc.active[def.Name] {
		return maxDepth + 1
	}
	dc.active[def.Name] = true
	d := dc.depth(def.SelectionSet)
	delete(dc.active, def.Name)
	dc.memo[def.Name] = d
	return d
}
