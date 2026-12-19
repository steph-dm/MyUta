package graph

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/99designs/gqlgen/graphql"
	"github.com/vektah/gqlparser/v2"
	"github.com/vektah/gqlparser/v2/gqlerror"

	"github.com/steph-dm/MyUta/backend/internal/apperror"
	"github.com/steph-dm/MyUta/backend/internal/service"
)

type gqlResp struct {
	Errors []struct {
		Message    string         `json:"message"`
		Extensions map[string]any `json:"extensions"`
	} `json:"errors"`
}

func post(t *testing.T, h http.Handler, body string) (int, gqlResp) {
	t.Helper()
	r := httptest.NewRequest(http.MethodPost, "/graphql", strings.NewReader(body))
	r.Header.Set("Content-Type", "application/json")
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, r)
	var out gqlResp
	_ = json.Unmarshal(rec.Body.Bytes(), &out)
	return rec.Code, out
}

func TestPresenterShowsValidationErrors(t *testing.T) {
	h := NewHandler(&service.Services{}, false)
	cases := map[string]string{
		`{"query":"{ nope }"}`: `Cannot query field "nope"`,
		`{"query":"query($m: MachineType!){ reviews(filter:{machineType:$m}){ totalCount } }","variables":{"m":"UTAU"}}`: "not a valid MachineType",
		`{"query":"{ me { "}`: "Expected Name",
	}
	for body, want := range cases {
		_, resp := post(t, h, body)
		if len(resp.Errors) == 0 || !strings.Contains(resp.Errors[0].Message, want) {
			t.Errorf("%s: got %+v", body, resp.Errors)
		}
	}
}

func TestAuthDirective(t *testing.T) {
	h := NewHandler(&service.Services{}, false)
	_, resp := post(t, h, `{"query":"{ dashboardStats { totalReviews } }"}`)
	if len(resp.Errors) == 0 || resp.Errors[0].Extensions["code"] != string(apperror.CodeUnauthenticated) {
		t.Fatalf("anonymous dashboardStats: %+v", resp.Errors)
	}
}

func TestNoGetTransport(t *testing.T) {
	h := NewHandler(&service.Services{}, false)
	r := httptest.NewRequest(http.MethodGet, "/graphql?query=%7Bme%7Bid%7D%7D", nil)
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, r)
	if strings.Contains(rec.Body.String(), `"data":{`) {
		t.Fatalf("GET query executed: %s", rec.Body)
	}
}

func TestComplexityLimit(t *testing.T) {
	h := NewHandler(&service.Services{}, false)
	_, resp := post(t, h, `{"query":"{ reviews(limit:100){ items { song { reviews { song { reviews { id } } } } } } }"}`)
	if len(resp.Errors) == 0 || resp.Errors[0].Extensions["code"] != "COMPLEXITY_LIMIT_EXCEEDED" {
		t.Fatalf("expensive query accepted: %+v", resp.Errors)
	}
}

func parse(t *testing.T, q string) *graphql.OperationContext {
	t.Helper()
	schema := NewExecutableSchema(Config{Resolvers: &Resolver{}}).Schema()
	doc, err := gqlparser.LoadQueryWithRules(schema, q, nil)
	if err != nil {
		t.Fatal(err)
	}
	return &graphql.OperationContext{Operation: doc.Operations[0], Doc: doc}
}

func TestLimitsDepthAndRootFields(t *testing.T) {
	deep := "{ review(id:\"x\") { song { artist { songs { artist { songs { artist { songs { artist { songs { artist { id } } } } } } } } } } } }"
	if err := (Limits{}).MutateOperationContext(context.Background(), parse(t, deep)); err == nil || err.Extensions["reason"] != string(apperror.ReasonQueryTooDeep) {
		t.Fatalf("deep query: %v", err)
	}
	var b strings.Builder
	b.WriteString("{")
	for i := range 16 {
		b.WriteString(" a")
		b.WriteString(strings.Repeat("x", i+1))
		b.WriteString(": serverInfo { ocrEnabled }")
	}
	b.WriteString("}")
	if err := (Limits{}).MutateOperationContext(context.Background(), parse(t, b.String())); err == nil || err.Extensions["reason"] != string(apperror.ReasonTooManyFields) {
		t.Fatalf("16 root fields: %v", err)
	}
	if err := (Limits{}).MutateOperationContext(context.Background(), parse(t, "{ me { id } }")); err != nil {
		t.Fatalf("simple query rejected: %v", err)
	}
}

func TestLimitsFragmentAliasBypassAndMutationBatching(t *testing.T) {
	// Inline fragment wrapping 16 aliased root fields must not bypass maxRootFields.
	var inline strings.Builder
	inline.WriteString("{ ... on Query {")
	for i := range 16 {
		inline.WriteString(" a")
		inline.WriteString(strings.Repeat("x", i+1))
		inline.WriteString(": serverInfo { ocrEnabled }")
	}
	inline.WriteString(" } }")
	if err := (Limits{}).MutateOperationContext(context.Background(), parse(t, inline.String())); err == nil || err.Extensions["reason"] != string(apperror.ReasonTooManyFields) {
		t.Fatalf("inline fragment bypass accepted: %v", err)
	}

	// Named fragment spread wrapping 16 aliased root fields must not bypass maxRootFields.
	var named strings.Builder
	named.WriteString("query { ...F } fragment F on Query {")
	for i := range 16 {
		named.WriteString(" b")
		named.WriteString(strings.Repeat("y", i+1))
		named.WriteString(": serverInfo { ocrEnabled }")
	}
	named.WriteString(" }")
	if err := (Limits{}).MutateOperationContext(context.Background(), parse(t, named.String())); err == nil || err.Extensions["reason"] != string(apperror.ReasonTooManyFields) {
		t.Fatalf("named fragment bypass accepted: %v", err)
	}

	// Mutation alias batching (e.g. multiple aliased login mutations in one request) must be blocked.
	batchMut := `mutation { a: login(email:"a@b.co", password:"x"){ id } b: login(email:"a@b.co", password:"y"){ id } }`
	if err := (Limits{}).MutateOperationContext(context.Background(), parse(t, batchMut)); err == nil || err.Extensions["reason"] != string(apperror.ReasonTooManyFields) {
		t.Fatalf("mutation alias batching accepted: %v", err)
	}

	// Single mutation root field must still be allowed.
	singleMut := `mutation { login(email:"a@b.co", password:"x"){ id } }`
	if err := (Limits{}).MutateOperationContext(context.Background(), parse(t, singleMut)); err != nil {
		t.Fatalf("single mutation rejected: %v", err)
	}
}

func TestIntrospectionDisabledInProduction(t *testing.T) {
	h := NewHandler(&service.Services{}, false)
	_, resp := post(t, h, `{"query":"{ __schema { types { name } } }"}`)
	if len(resp.Errors) == 0 {
		t.Fatal("introspection succeeded when disabled")
	}
}

func TestLimitsFragmentDAGNoExponentialBlowupAndTypenameAliases(t *testing.T) {
	// Acyclic 24-level diamond fragment DAG: valid GraphQL, depth 24 (<= 50), 2^24 = 16.7M paths if not memoized.
	var dag strings.Builder
	dag.WriteString("query { ...a0 }")
	for i := range 24 {
		aCur := "a" + strings.Repeat("x", i)
		bCur := "b" + strings.Repeat("x", i)
		aNext := "a" + strings.Repeat("x", i+1)
		bNext := "b" + strings.Repeat("x", i+1)
		if i == 0 {
			dag.WriteString(" fragment a0 on Query { ..." + aNext + " ..." + bNext + " }")
		} else {
			dag.WriteString(" fragment " + aCur + " on Query { ..." + aNext + " ..." + bNext + " }")
			dag.WriteString(" fragment " + bCur + " on Query { ..." + aNext + " ..." + bNext + " }")
		}
	}
	leafA := "a" + strings.Repeat("x", 24)
	leafB := "b" + strings.Repeat("x", 24)
	q := dag.String() + " fragment " + leafA + " on Query { __typename } fragment " + leafB + " on Query { __typename }"
	oc := parse(t, q)
	done := make(chan *gqlerror.Error, 1)
	go func() {
		done <- (Limits{}).MutateOperationContext(context.Background(), oc)
	}()
	select {
	case <-done:
	case <-time.After(200 * time.Millisecond):
		t.Fatal("Limits took >200ms on a 24-level acyclic fragment DAG (exponential blowup DoS)")
	}

	// Also verify the full HTTP handler rejects the 24-level diamond fragment DAG quickly before gqlgen expands it.
	h := NewHandler(&service.Services{}, false)
	body, _ := json.Marshal(map[string]string{"query": q})
	httpDone := make(chan gqlResp, 1)
	go func() {
		_, resp := post(t, h, string(body))
		httpDone <- resp
	}()
	select {
	case resp := <-httpDone:
		if len(resp.Errors) == 0 || resp.Errors[0].Extensions["reason"] != string(apperror.ReasonTooManyFields) {
			t.Fatalf("expected TOO_MANY_FIELDS for fragment bomb, got: %+v", resp.Errors)
		}
	case <-time.After(500 * time.Millisecond):
		t.Fatal("HTTP /graphql handler took >500ms on a 24-level acyclic fragment DAG (gqlgen expansion DoS)")
	}

	// Excessive aliased __typename fields must not bypass root field limits.
	var typenames strings.Builder
	typenames.WriteString("{")
	for i := range 30 {
		typenames.WriteString(" t")
		typenames.WriteString(strings.Repeat("x", i+1))
		typenames.WriteString(": __typename")
	}
	typenames.WriteString(" }")
	if err := (Limits{}).MutateOperationContext(context.Background(), parse(t, typenames.String())); err == nil || err.Extensions["reason"] != string(apperror.ReasonTooManyFields) {
		t.Fatalf("aliased __typename flood accepted: %v", err)
	}
}
