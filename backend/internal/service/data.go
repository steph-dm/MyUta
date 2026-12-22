package service

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/csv"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/google/uuid"

	"github.com/steph-dm/MyUta/backend/internal/apperror"
	"github.com/steph-dm/MyUta/backend/internal/config"
	"github.com/steph-dm/MyUta/backend/internal/domain"
	"github.com/steph-dm/MyUta/backend/internal/ratelimit"
	"github.com/steph-dm/MyUta/backend/internal/scalar"
	"github.com/steph-dm/MyUta/backend/internal/storage"
	"github.com/steph-dm/MyUta/backend/internal/validator"
)

// ExportFormatVersion is written into every JSON export. Version 1 files
// (written before the field existed) are still accepted by Import.
const ExportFormatVersion = 2

// DataService exports and imports a user's data.
type DataService struct{ d Deps }

// --- export ---------------------------------------------------------------------------------------

type exportReview struct {
	CreatedAt   time.Time            `json:"createdAt"`
	Date        string               `json:"date"`
	Score       float64              `json:"score"`
	MachineType domain.MachineType   `json:"machineType"`
	KeyChange   int                  `json:"keyChange"`
	Variant     *string              `json:"variant"`
	Issues      []domain.Issue       `json:"issues"`
	Notes       *string              `json:"notes"`
	Details     *domain.ScoreDetails `json:"details,omitempty"`
	Song        string               `json:"song"`
	Artist      string               `json:"artist"`
	Genres      []domain.Genre       `json:"genres"`
	YouTubeURL  *string              `json:"youtubeUrl"`
}

type exportFavorite struct {
	Song       string         `json:"song"`
	Artist     string         `json:"artist"`
	Genres     []domain.Genre `json:"genres"`
	YouTubeURL *string        `json:"youtubeUrl"`
}

type exportGoal struct {
	Song        string             `json:"song"`
	Artist      string             `json:"artist"`
	MachineType domain.MachineType `json:"machineType"`
	TargetScore float64            `json:"targetScore"`
}

type exportDoc struct {
	Format          string           `json:"format"`
	Version         int              `json:"version"`
	ExportedAt      string           `json:"exportedAt"`
	Profile         map[string]any   `json:"profile"`
	Reviews         []exportReview   `json:"reviews"`
	Favorites       []exportFavorite `json:"favorites"`
	Library         []exportFavorite `json:"unreviewedSongs,omitempty"`
	EmptyArtists    []string         `json:"emptyArtists,omitempty"`
	FavoriteArtists []string         `json:"favoriteArtists"`
	Goals           []exportGoal     `json:"goals"`
}

// ExportFile is a ready-to-download file.
type ExportFile struct {
	Filename    string
	ContentType string
	Body        []byte
}

// csvColumns is the CSV layout, used for export and recognised on import.
var csvColumns = []string{"date", "song", "artist", "score", "machine_type", "key_change", "variant", "genres", "issues", "notes", "youtube_url", "created_at", "details"}

func (s *DataService) Export(ctx context.Context, format string) (*ExportFile, error) {
	id, err := caller(ctx)
	if err != nil {
		return nil, err
	}
	if err := s.d.Limiter.Take(ratelimit.Export, id.UserID); err != nil {
		return nil, err
	}
	ctx, cancel := context.WithTimeout(ctx, 30*time.Second)
	defer cancel()
	data, err := s.d.Store.ExportData(ctx, id.UserID)
	if err != nil {
		return nil, err
	}
	now := s.d.Now()
	base := "myuta-export-" + now.Format("2006-01-02")

	reviews := make([]exportReview, 0, len(data.Reviews))
	for _, r := range data.Reviews {
		reviews = append(reviews, exportReview{
			CreatedAt: r.Review.CreatedAt.UTC(), Date: scalar.FormatDate(r.Review.PerformedOn), Score: r.Review.Score, MachineType: r.Review.MachineType,
			KeyChange: r.Review.KeyChange, Variant: r.Review.Variant, Issues: nonNil(r.Review.Issues), Notes: r.Review.Notes,
			Details: r.Review.Details, Song: r.SongTitle, Artist: r.ArtistName, Genres: nonNil(r.Genres), YouTubeURL: r.YouTubeURL,
		})
	}

	switch format {
	case "csv":
		var buf bytes.Buffer
		buf.WriteString("\uFEFF") // byte-order mark: Excel then reads the file as UTF-8
		w := csv.NewWriter(&buf)
		_ = w.Write(csvColumns)
		for _, r := range reviews {
			details, e := json.Marshal(r.Details)
			if e != nil {
				return nil, e
			}
			_ = w.Write([]string{
				r.Date, csvSafe(r.Song), csvSafe(r.Artist), strconv.FormatFloat(r.Score, 'f', -1, 64),
				string(r.MachineType), strconv.Itoa(r.KeyChange), csvSafe(deref(r.Variant)),
				joinEnum(r.Genres), joinEnum(r.Issues), csvSafe(deref(r.Notes)), csvSafe(deref(r.YouTubeURL)), r.CreatedAt.Format(time.RFC3339Nano), string(details),
			})
		}
		w.Flush()
		return &ExportFile{Filename: base + ".csv", ContentType: "text/csv; charset=utf-8", Body: buf.Bytes()}, w.Error()
	case "json", "":
		doc := exportDoc{
			Format: "myuta-export", Version: ExportFormatVersion, ExportedAt: now.UTC().Format(time.RFC3339),
			Profile: map[string]any{
				"name": data.User.Name, "defaultMachineType": data.User.DefaultMachineType,
				"language": data.User.Language, "createdAt": data.User.CreatedAt.UTC().Format(time.RFC3339),
			},
			Reviews: reviews, Favorites: []exportFavorite{}, FavoriteArtists: nonNil(data.FavoriteArtists), Goals: []exportGoal{},
		}
		doc.EmptyArtists = data.EmptyArtists
		for _, u := range data.Library {
			doc.Library = append(doc.Library, exportFavorite{Song: u.SongTitle, Artist: u.ArtistName, Genres: nonNil(u.Genres), YouTubeURL: u.YouTubeURL})
		}
		for _, f := range data.FavoriteSongs {
			doc.Favorites = append(doc.Favorites, exportFavorite{Song: f.SongTitle, Artist: f.ArtistName, Genres: nonNil(f.Genres), YouTubeURL: f.YouTubeURL})
		}
		for _, g := range data.Goals {
			doc.Goals = append(doc.Goals, exportGoal{Song: g.SongTitle, Artist: g.ArtistName, MachineType: g.MachineType, TargetScore: g.TargetScore})
		}
		body, err := json.MarshalIndent(doc, "", "  ")
		return &ExportFile{Filename: base + ".json", ContentType: "application/json; charset=utf-8", Body: body}, err
	case "bridge":
		body, err := buildBridgeExport(data, now)
		return &ExportFile{Filename: base + ".bridge.json", ContentType: "application/json; charset=utf-8", Body: body}, err
	default:
		return nil, apperror.BadInput(apperror.ReasonInvalidImport, "format", "Format must be json, csv or bridge")
	}
}

type bridgeConflictKeys struct {
	Kanji   []string `json:"kanji"`
	Lexemes []string `json:"lexemes"`
	Songs   []string `json:"songs"`
}

type bridgeSong struct {
	Key             string               `json:"key"`
	Artist          string               `json:"artist"`
	Title           string               `json:"title"`
	YouTubeID       *string              `json:"youtubeId,omitempty"`
	Machines        []domain.MachineType `json:"machines,omitempty"`
	BestScore       *float64             `json:"bestScore,omitempty"`
	LastPerformedOn *string              `json:"lastPerformedOn,omitempty"`
}

type bridgeEntities struct {
	Songs []bridgeSong `json:"songs"`
}

type bridgeEnvelope struct {
	Schema       string             `json:"schema"`
	ExportedAt   string             `json:"exportedAt"`
	SourceApp    string             `json:"sourceApp"`
	Entities     bridgeEntities     `json:"entities"`
	ConflictKeys bridgeConflictKeys `json:"conflictKeys"`
}

// buildBridgeExport emits a privacy-preserving koe-portfolio.bridge.v1 envelope
// with canonical song keys and optional 11-char YouTube IDs only.
func buildBridgeExport(data *storage.ExportData, now time.Time) ([]byte, error) {
	byKey := map[string]*bridgeSong{}
	machineSets := map[string]map[domain.MachineType]bool{}

	touchSong := func(artistRaw, titleRaw string, yt *string) *bridgeSong {
		// Strip '|' from bridge identity fields so canonical song keys remain unambiguous.
		artistClean := domain.CleanText(strings.ReplaceAll(artistRaw, "|", " "))
		titleClean := domain.CleanText(strings.ReplaceAll(titleRaw, "|", " "))
		artistKey := domain.NormalizeKey(artistClean)
		titleKey := domain.NormalizeKey(titleClean)
		if artistKey == "" || titleKey == "" {
			return nil
		}
		key := "song:" + artistKey + "|" + titleKey
		s, ok := byKey[key]
		if !ok {
			s = &bridgeSong{
				Key:    key,
				Artist: artistClean,
				Title:  titleClean,
			}
			byKey[key] = s
			machineSets[key] = map[domain.MachineType]bool{}
		}
		if s.YouTubeID == nil && yt != nil {
			if id := validator.VideoID(*yt); len(id) == 11 {
				s.YouTubeID = &id
			}
		}
		return s
	}

	for _, r := range data.Reviews {
		s := touchSong(r.ArtistName, r.SongTitle, r.YouTubeURL)
		if s == nil {
			continue
		}
		if r.Review != nil {
			if r.Review.MachineType.IsValid() {
				machineSets[s.Key][r.Review.MachineType] = true
			}
			if s.BestScore == nil || r.Review.Score > *s.BestScore {
				sc := r.Review.Score
				s.BestScore = &sc
			}
			day := scalar.FormatDate(r.Review.PerformedOn)
			if s.LastPerformedOn == nil || day > *s.LastPerformedOn {
				s.LastPerformedOn = &day
			}
		}
	}
	for _, item := range data.Library {
		touchSong(item.ArtistName, item.SongTitle, item.YouTubeURL)
	}
	for _, item := range data.FavoriteSongs {
		touchSong(item.ArtistName, item.SongTitle, item.YouTubeURL)
	}

	songs := make([]bridgeSong, 0, len(byKey))
	for k, s := range byKey {
		if set := machineSets[k]; len(set) > 0 {
			machines := make([]domain.MachineType, 0, len(set))
			for m := range set {
				machines = append(machines, m)
			}
			slices.Sort(machines)
			s.Machines = machines
		}
		songs = append(songs, *s)
	}
	slices.SortFunc(songs, func(a, b bridgeSong) int {
		return strings.Compare(a.Key, b.Key)
	})

	env := bridgeEnvelope{
		Schema:     "koe-portfolio.bridge.v1",
		ExportedAt: now.UTC().Format(time.RFC3339),
		SourceApp:  "myuta",
		Entities:   bridgeEntities{Songs: songs},
		ConflictKeys: bridgeConflictKeys{
			Kanji:   []string{"key", "lastAt", "reps"},
			Lexemes: []string{"key", "lastReviewedAt", "statusRank"},
			Songs:   []string{"key", "sourceApp"},
		},
	}
	return json.MarshalIndent(env, "", "  ")
}

var csvFormulaRe = regexp.MustCompile("^(?:[\t\r\n]|[ \t\r\n\f\v\u3000]*[=+\\-@\uFF1D\uFF0B\uFF0D\uFF20])")

// csvSafe stops spreadsheet programs from running cell contents as formulas.
func csvSafe(s string) string {
	if s != "" && csvFormulaRe.MatchString(s) {
		return "'" + s
	}
	return s
}

// csvUnsafe reverses csvSafe on import.
func csvUnsafe(s string) string {
	if len(s) > 1 && s[0] == '\'' && csvFormulaRe.MatchString(s[1:]) {
		return s[1:]
	}
	return s
}

// --- import ----------------------------------------------------------------------------------------

// RowError explains why one entry of an import file was skipped.
type RowError struct {
	Section string // reviews, favorites, favoriteArtists, goals
	Row     int    // 1-based entry number (for CSV: the line number)
	Field   string
	Code    string
	Message string
}

type ImportResult struct {
	ReviewsImported   int
	ReviewsDuplicate  int
	ReviewsSkipped    int
	FavoritesImported int
	GoalsImported     int
	Errors            []RowError
}

// importReview accepts version 1 (RFC 3339 dates, no keyChange) and version 2.
type importReview struct {
	CreatedAt   time.Time            `json:"createdAt"`
	Date        string               `json:"date"`
	Score       json.Number          `json:"score"`
	MachineType string               `json:"machineType"`
	KeyChange   int                  `json:"keyChange"`
	Variant     *string              `json:"variant"`
	Issues      []string             `json:"issues"`
	Notes       *string              `json:"notes"`
	Details     *domain.ScoreDetails `json:"details"`
	Song        string               `json:"song"`
	Artist      string               `json:"artist"`
	Genres      []string             `json:"genres"`
	YouTubeURL  *string              `json:"youtubeUrl"`
	row         int
	keyErr      *RowError
}

type importDoc struct {
	Version         int              `json:"version"`
	Reviews         []importReview   `json:"reviews"`
	Favorites       []exportFavorite `json:"favorites"`
	Library         []exportFavorite `json:"unreviewedSongs,omitempty"`
	EmptyArtists    []string         `json:"emptyArtists,omitempty"`
	FavoriteArtists []string         `json:"favoriteArtists"`
	Goals           []exportGoal     `json:"goals"`
}

func invalidImport(msg string) error {
	return apperror.BadInput(apperror.ReasonInvalidImport, "file", msg)
}

func (s *DataService) Import(ctx context.Context, filename string, file io.Reader) (*ImportResult, error) {
	id, err := caller(ctx)
	if err != nil {
		return nil, err
	}
	if err := s.d.Limiter.Take(ratelimit.Import, id.UserID); err != nil {
		return nil, err
	}
	data, err := io.ReadAll(io.LimitReader(file, config.MaxUploadBytes+1))
	if err != nil {
		return nil, err
	}
	if int64(len(data)) > config.MaxUploadBytes {
		return nil, apperror.TooLarge(config.MaxUploadBytes)
	}
	doc, err := parseImport(filename, data)
	if err != nil {
		return nil, err
	}
	if len(doc.Reviews) > config.MaxImportRows || len(doc.Library)+len(doc.EmptyArtists)+len(doc.Goals)+len(doc.Favorites)+len(doc.FavoriteArtists) > config.MaxImportRows*3 {
		return nil, apperror.BadInput(apperror.ReasonImportTooManyRows, "file",
			fmt.Sprintf("A file can contain at most %d reviews", config.MaxImportRows))
	}

	res := &ImportResult{Errors: []RowError{}}
	type validRow struct {
		created time.Time
		song    *cleanSong
		review  ReviewInput
	}
	var rows []validRow
	for i, r := range doc.Reviews {
		row := r.row
		if row == 0 {
			row = i + 1
		}
		song, in, rowErr := validateImportRow(r, s.d.Now())
		if rowErr != nil {
			rowErr.Section, rowErr.Row = "reviews", row
			res.Errors = append(res.Errors, *rowErr)
			res.ReviewsSkipped++
			continue
		}
		rows = append(rows, validRow{song: song, review: in, created: r.CreatedAt})
	}

	ctx, cancel := context.WithTimeout(ctx, 45*time.Second)
	defer cancel()
	err = s.d.Store.InTx(ctx, func(tx storage.Store) error {
		songIDs := map[string]string{}
		songID := func(c *cleanSong) (string, error) {
			k := domain.NormalizeKey(c.artist) + "\x00" + domain.NormalizeKey(c.title)
			if v, ok := songIDs[k]; ok {
				return v, nil
			}
			v, err := ensureSong(ctx, tx, id.UserID, c)
			if err == nil {
				songIDs[k] = v
			}
			return v, err
		}
		existing, err := tx.ImportSnapshot(ctx, id.UserID)
		if err != nil {
			return err
		}
		counts := map[[32]byte]int{}
		for i := range existing {
			k, kerr := takeKey(&existing[i])
			if kerr != nil {
				return kerr
			}
			counts[k]++
		}
		for i, name := range doc.EmptyArtists {
			clean, e := validator.ArtistName(name)
			if e != nil {
				res.Errors = append(res.Errors, rowError("emptyArtists", i+1, e))
				continue
			}
			if _, e = tx.EnsureArtist(ctx, id.UserID, clean); e != nil {
				return e
			}
		}
		for i, f := range doc.Library {
			clean, e := SongInput{Title: f.Song, ArtistName: f.Artist, Genres: f.Genres, YouTubeURL: f.YouTubeURL}.clean()
			if e != nil {
				res.Errors = append(res.Errors, rowError("unreviewedSongs", i+1, e))
				continue
			}
			if _, e = songID(clean); e != nil {
				return e
			}
		}
		var insert []*storage.Review
		for _, row := range rows {
			sid, err := songID(row.song)
			if err != nil {
				return err
			}
			rev := &storage.Review{ID: uuid.NewString(), UserID: id.UserID, SongID: sid}
			if err := row.review.apply(rev, s.d.Now()); err != nil {
				return err // already validated; cannot happen
			}
			rev.CreatedAt = row.created.UTC()
			rev.Issues = nonNil(rev.Issues)
			key, kerr := takeKey(rev)
			if kerr != nil {
				return kerr
			}
			if counts[key] > 0 {
				counts[key]--
				res.ReviewsDuplicate++
				continue
			}
			insert = append(insert, rev)
		}
		if err = tx.InsertTakes(ctx, insert); err != nil {
			return err
		}
		res.ReviewsImported = len(insert)
		for i, f := range doc.Favorites {
			c, err := SongInput{Title: f.Song, ArtistName: f.Artist, Genres: f.Genres, YouTubeURL: f.YouTubeURL}.clean()
			if err != nil {
				res.Errors = append(res.Errors, rowError("favorites", i+1, err))
				continue
			}
			sid, err := songID(c)
			if err != nil {
				return err
			}
			if err := tx.SetSongFavorite(ctx, id.UserID, sid, true); err != nil {
				return err
			}
			res.FavoritesImported++
		}
		for i, name := range doc.FavoriteArtists {
			clean, err := validator.ArtistName(name)
			if err != nil {
				res.Errors = append(res.Errors, rowError("favoriteArtists", i+1, err))
				continue
			}
			a, err := tx.EnsureArtist(ctx, id.UserID, clean)
			if err != nil {
				return err
			}
			if err := tx.SetArtistFavorite(ctx, id.UserID, a.ID, true); err != nil {
				return err
			}
		}
		for i, g := range doc.Goals {
			c, err := SongInput{Title: g.Song, ArtistName: g.Artist}.clean()
			var target float64
			if err == nil {
				if !g.MachineType.IsValid() {
					err = apperror.BadInput(apperror.ReasonInvalidMachine, "machineType", "Invalid machine type")
				} else if v, serr := validator.Score(g.TargetScore); serr != nil || v <= 0 {
					err = apperror.BadInput(apperror.ReasonScoreRange, "targetScore", "Invalid goal")
				} else {
					target = v
				}
			}
			if err != nil {
				res.Errors = append(res.Errors, rowError("goals", i+1, err))
				continue
			}
			sid, err := songID(c)
			if err != nil {
				return err
			}
			if err := tx.SetGoal(ctx, id.UserID, sid, g.MachineType, &target); err != nil {
				return err
			}
			res.GoalsImported++
		}
		return nil
	})
	if err != nil {
		return nil, err
	}
	return res, nil
}

// Count equal observations, independent of generated IDs and import time.
func takeKey(r *storage.Review) ([32]byte, error) {
	data, err := json.Marshal([]any{r.SongID, scalar.FormatDate(r.PerformedOn), r.Score, r.MachineType, r.KeyChange, r.Variant, nonNil(r.Issues), r.Notes, r.Details})
	if err != nil {
		return [32]byte{}, err
	}
	return sha256.Sum256(data), nil
}

func validateImportRow(r importReview, now time.Time) (*cleanSong, ReviewInput, *RowError) {
	if r.keyErr != nil {
		return nil, ReviewInput{}, r.keyErr
	}
	date, err := parseImportDate(r.Date)
	if err != nil {
		return nil, ReviewInput{}, toRowError(err)
	}
	score, err := r.Score.Float64()
	if err != nil {
		return nil, ReviewInput{}, toRowError(apperror.BadInput(apperror.ReasonScoreRange, "score", "Score must be a number"))
	}
	genres := make([]domain.Genre, 0, len(r.Genres))
	for _, g := range r.Genres {
		genres = append(genres, domain.Genre(strings.ToUpper(strings.TrimSpace(g))))
	}
	issues := make([]domain.Issue, 0, len(r.Issues))
	for _, i := range r.Issues {
		issues = append(issues, domain.Issue(strings.ToUpper(strings.TrimSpace(i))))
	}
	song, err := SongInput{Title: r.Song, ArtistName: r.Artist, Genres: genres, YouTubeURL: r.YouTubeURL, GeneratedYoutube: false}.clean()
	if err != nil {
		return nil, ReviewInput{}, toRowError(err)
	}
	in := ReviewInput{
		Date: date, Score: score, MachineType: domain.MachineType(strings.ToUpper(strings.TrimSpace(r.MachineType))),
		KeyChange: r.KeyChange, Variant: r.Variant, Issues: issues, Notes: r.Notes, Details: r.Details,
	}
	if err := in.apply(&storage.Review{}, now); err != nil { // validation only
		return nil, ReviewInput{}, toRowError(err)
	}
	return song, in, nil
}

// parseImportDate accepts YYYY-MM-DD and RFC 3339. Version-1 files stored the
// chosen day at midnight UTC, so the UTC calendar day is the intended day.
func parseImportDate(s string) (time.Time, error) {
	s = strings.TrimSpace(s)
	if d, err := scalar.ParseDate(s); err == nil {
		return d, nil
	}
	if t, err := time.Parse(time.RFC3339, s); err == nil {
		t = t.UTC()
		return time.Date(t.Year(), t.Month(), t.Day(), 0, 0, 0, 0, time.UTC), nil
	}
	return time.Time{}, apperror.BadInput(apperror.ReasonDateInvalid, "date", "Date must look like 2026-11-21")
}

func toRowError(err error) *RowError {
	var ae *apperror.AppError
	if errors.As(err, &ae) {
		return &RowError{Field: ae.Field, Code: string(ae.Reason), Message: ae.Message}
	}
	return &RowError{Code: string(apperror.ReasonInvalidImport), Message: "Invalid entry"}
}

func rowError(section string, row int, err error) RowError {
	re := toRowError(err)
	re.Section, re.Row = section, row
	return *re
}

func parseImport(filename string, data []byte) (*importDoc, error) {
	trimmed := bytes.TrimSpace(bytes.TrimPrefix(data, []byte("\uFEFF")))
	if len(trimmed) == 0 {
		return nil, invalidImport("The file is empty")
	}
	if trimmed[0] == '{' || strings.HasSuffix(strings.ToLower(filename), ".json") {
		var doc importDoc
		dec := json.NewDecoder(bytes.NewReader(trimmed))
		dec.UseNumber()
		if err := dec.Decode(&doc); err != nil || dec.Decode(new(any)) != io.EOF || (doc.Reviews == nil && doc.Library == nil && doc.Favorites == nil && doc.FavoriteArtists == nil && doc.EmptyArtists == nil && doc.Goals == nil) {
			return nil, invalidImport("The file is not valid MyUta JSON")
		}
		if doc.Version > ExportFormatVersion {
			return nil, invalidImport("This file was made by a newer version of MyUta")
		}
		return &doc, nil
	}
	return parseCSV(trimmed)
}

// parseCSV streams the CSV export (and older column names), stopping as soon
// as MaxImportRows is exceeded so oversized files are not materialized in RAM.
func parseCSV(data []byte) (*importDoc, error) {
	r := csv.NewReader(bytes.NewReader(data))
	r.FieldsPerRecord = 0
	header, err := r.Read()
	if err != nil || len(header) == 0 {
		return nil, invalidImport("The file is not valid CSV")
	}
	col := map[string]int{}
	for i, h := range header {
		key := strings.ReplaceAll(strings.ToLower(strings.TrimSpace(h)), "_", "")
		if _, found := col[key]; found {
			return nil, invalidImport("Duplicate CSV column")
		}
		col[key] = i
	}
	for _, required := range []string{"date", "song", "artist", "score", "machinetype"} {
		if _, ok := col[required]; !ok {
			return nil, invalidImport("The CSV header must contain date, song, artist, score and machine_type")
		}
	}
	get := func(rec []string, name string) string {
		if i, ok := col[name]; ok && i < len(rec) {
			return strings.TrimSpace(rec[i])
		}
		return ""
	}
	opt := func(rec []string, name string) *string {
		v := csvUnsafe(get(rec, name))
		if v == "" {
			return nil
		}
		return &v
	}
	list := func(v string) []string {
		var out []string
		for _, p := range strings.FieldsFunc(v, func(r rune) bool { return r == ';' || r == ',' || r == '|' }) {
			if p = strings.TrimSpace(p); p != "" {
				out = append(out, p)
			}
		}
		return out
	}
	doc := &importDoc{Version: ExportFormatVersion}
	for rowNum := 2; ; rowNum++ {
		rec, err := r.Read()
		if errors.Is(err, io.EOF) {
			break
		}
		if err != nil {
			return nil, invalidImport("The file is not valid CSV")
		}
		if len(rec) == 1 && strings.TrimSpace(rec[0]) == "" {
			continue
		}
		if len(doc.Reviews) >= config.MaxImportRows {
			return nil, apperror.BadInput(apperror.ReasonImportTooManyRows, "file",
				fmt.Sprintf("A file can contain at most %d reviews", config.MaxImportRows))
		}
		ir := importReview{
			Date: get(rec, "date"), Score: json.Number(get(rec, "score")), MachineType: get(rec, "machinetype"),
			Variant: opt(rec, "variant"), Issues: list(get(rec, "issues")), Notes: opt(rec, "notes"),
			Song: csvUnsafe(get(rec, "song")), Artist: csvUnsafe(get(rec, "artist")), Genres: list(get(rec, "genres")),
			YouTubeURL: opt(rec, "youtubeurl"), row: rowNum,
		}
		if stamp := get(rec, "createdat"); stamp != "" {
			created, e := time.Parse(time.RFC3339Nano, stamp)
			if e != nil {
				return nil, invalidImport("Invalid CSV created_at")
			}
			ir.CreatedAt = created
		}
		if details := get(rec, "details"); details != "" {
			if json.Unmarshal([]byte(details), &ir.Details) != nil {
				return nil, invalidImport("Invalid CSV score details")
			}
		}
		if k := get(rec, "keychange"); k != "" {
			n, err := strconv.Atoi(strings.TrimPrefix(csvUnsafe(k), "+"))
			if err != nil {
				ir.keyErr = &RowError{Field: "keyChange", Code: string(apperror.ReasonKeyChangeRange), Message: "Key change must be a whole number"}
			}
			ir.KeyChange = n
		}
		doc.Reviews = append(doc.Reviews, ir)
	}
	return doc, nil
}

func nonNil[T any](s []T) []T {
	if s == nil {
		return []T{}
	}
	return s
}

func deref(s *string) string {
	if s == nil {
		return ""
	}
	return *s
}

func joinEnum[T ~string](vals []T) string {
	out := make([]string, len(vals))
	for i, v := range vals {
		out[i] = string(v)
	}
	return strings.Join(out, ";")
}
