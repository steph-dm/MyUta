package service

import (
	"bytes"
	"errors"
	"math"
	"testing"
	"time"

	"github.com/steph-dm/MyUta/backend/internal/apperror"
	"github.com/steph-dm/MyUta/backend/internal/config"
	"github.com/steph-dm/MyUta/backend/internal/domain"
	"github.com/steph-dm/MyUta/backend/internal/storage"
)

func TestBuildBridgeExportEnvelope(t *testing.T) {
	yt := "https://www.youtube.com/watch?v=dQw4w9WgXcQ"
	badYT := "https://www.youtube.com/watch?v=short"
	now := time.Date(2026, 12, 22, 12, 0, 0, 0, time.UTC)
	data := &storage.ExportData{
		User: &storage.User{ID: "u-secret", Email: "private@example.com", Name: "Secret"},
		Reviews: []*storage.ExportReview{
			{
				Review:     &storage.Review{PerformedOn: time.Date(2026, 11, 20, 0, 0, 0, 0, time.UTC), Score: 91.234, MachineType: domain.MachineDAM},
				SongTitle:  "アイドル",
				ArtistName: "ＹＯＡＳＯＢＩ",
				YouTubeURL: &yt,
			},
			{
				Review:     &storage.Review{PerformedOn: time.Date(2026, 12, 1, 0, 0, 0, 0, time.UTC), Score: 88.5, MachineType: domain.MachineKStage},
				SongTitle:  "アイドル",
				ArtistName: "YOASOBI",
				YouTubeURL: &yt,
			},
		},
		Library: []*storage.ExportSong{
			{SongTitle: "𠮟られる", ArtistName: "Ado|Test", YouTubeURL: &badYT},
		},
	}
	raw, err := buildBridgeExport(data, now)
	if err != nil {
		t.Fatalf("buildBridgeExport failed: %v", err)
	}
	s := string(raw)
	for _, forbidden := range []string{"private@example.com", "u-secret", "id_key.bin", "hmac-sha256:", `"source":`, `"h":`} {
		if bytes.Contains(raw, []byte(forbidden)) {
			t.Fatalf("bridge export leaked forbidden value %q: %s", forbidden, s)
		}
	}
	if !bytes.Contains(raw, []byte(`"schema": "koe-portfolio.bridge.v1"`)) {
		t.Fatalf("missing bridge schema: %s", s)
	}
	if !bytes.Contains(raw, []byte(`"key": "song:yoasobi|アイドル"`)) {
		t.Fatalf("expected normalized song key song:yoasobi|アイドル, got: %s", s)
	}
	if !bytes.Contains(raw, []byte(`"youtubeId": "dQw4w9WgXcQ"`)) {
		t.Fatalf("expected 11-char youtubeId, got: %s", s)
	}
	if !bytes.Contains(raw, []byte(`"bestScore": 91.234`)) || !bytes.Contains(raw, []byte(`"lastPerformedOn": "2026-12-01"`)) {
		t.Fatalf("expected aggregated bestScore/lastPerformedOn, got: %s", s)
	}
	if !bytes.Contains(raw, []byte(`"key": "song:ado test|𠮟られる"`)) {
		t.Fatalf("expected pipe-free astral kanji song key, got: %s", s)
	}
}

func TestCSVFormulaProtection(t *testing.T) {
	cases := []struct {
		in   string
		want string
	}{
		{"", ""},
		{"plain text", "plain text"},
		{"アイドル", "アイドル"},
		{"𠮟る", "𠮟る"},
		{"=1+1", "'=1+1"},
		{"+SUM(A1)", "'+SUM(A1)"},
		{"-2+3", "'-2+3"},
		{"@cmd", "'@cmd"},
		{"\t=1+1", "'\t=1+1"},
		{"\r=1+1", "'\r=1+1"},
		{"\n=1+1", "'\n=1+1"},
		{" =1+1", "' =1+1"},
		{"   +cmd", "'   +cmd"},
		{"  -100", "'  -100"},
		{" @calc", "' @calc"},
		{"\t\tplain", "'\t\tplain"},
		{"＝1+1", "'＝1+1"},
		{"＋SUM(A1)", "'＋SUM(A1)"},
		{"－2+3", "'－2+3"},
		{"＠cmd", "'＠cmd"},
		{" ＝1+1", "' ＝1+1"},
		{"   ＠cmd", "'   ＠cmd"},
		{"\u3000＝1+1", "'\u3000＝1+1"},
		{"  normal", "  normal"},
		{"a=b", "a=b"},
	}
	for _, tc := range cases {
		if got := csvSafe(tc.in); got != tc.want {
			t.Errorf("csvSafe(%q) = %q, want %q", tc.in, got, tc.want)
		}
		if got := csvUnsafe(csvSafe(tc.in)); got != tc.in {
			t.Errorf("round trip %q -> %q", tc.in, got)
		}
	}
	for _, s := range []string{"=HYPERLINK(\"x\")", "+1", "-2 key", "@SUM(A1)", "plain", " ＝cmd", "\u3000＋1"} {
		if got := csvUnsafe(csvSafe(s)); got != s {
			t.Errorf("round trip %q -> %q", s, got)
		}
	}
}

func TestTakeKeyRejectsUnmarshalableScore(t *testing.T) {
	rev := &storage.Review{
		SongID:      "s1",
		PerformedOn: time.Date(2026, 12, 1, 0, 0, 0, 0, time.UTC),
		Score:       math.NaN(),
		MachineType: domain.MachineDAM,
	}
	if _, err := takeKey(rev); err == nil {
		t.Fatal("expected takeKey to return error for NaN score")
	}
}

func TestParseImportDate(t *testing.T) {
	for in, want := range map[string]string{
		"2026-11-20":           "2026-11-20",
		"2026-11-20T00:00:00Z": "2026-11-20", // version-1 export
		"2026-03-22T20:45:00Z": "2026-03-22", // the UTC day, as the old UI showed it
	} {
		d, err := parseImportDate(in)
		if err != nil || d.Format("2006-01-02") != want {
			t.Errorf("parseImportDate(%q) = %v %v", in, d, err)
		}
	}
	if _, err := parseImportDate("yesterday"); err == nil {
		t.Error("bad date accepted")
	}
}

func TestParseCSVAcceptsOldAndNewHeaders(t *testing.T) {
	old := "\uFEFFdate,song,artist,score,machineType,genres,issues,notes,youtubeUrl\n" +
		"2026-01-02,\"'=evil\",YOASOBI,90.5,DAM,POP;ANIME,RHYTHM,\"a, note\",\n"
	doc, err := parseImport("x.csv", []byte(old))
	if err != nil || len(doc.Reviews) != 1 {
		t.Fatalf("old header: %v %+v", err, doc)
	}
	r := doc.Reviews[0]
	if r.row != 2 || len(r.Genres) != 2 || *r.Notes != "a, note" || r.MachineType != "DAM" {
		t.Errorf("row parsed wrong: %+v", r)
	}
	if _, err := parseImport("x.csv", []byte("a,b\n1,2\n")); err == nil {
		t.Error("CSV without required columns accepted")
	}
	if _, err := parseImport("x.json", []byte(`{"version":99,"reviews":[]}`)); err == nil {
		t.Error("future export version accepted")
	}
	if _, err := parseImport("x.json", []byte(`{"reviews": [`)); err == nil {
		t.Error("broken JSON accepted")
	}
}

func TestParseCSVStopsAtMaxImportRows(t *testing.T) {
	var buf bytes.Buffer
	buf.WriteString("date,song,artist,score,machine_type\n")
	for range config.MaxImportRows + 50 {
		buf.WriteString("2026-01-01,Song,Artist,90,DAM\n")
	}
	// Trailing malformed row far past MaxImportRows proves streaming stopped before parsing the whole file.
	buf.WriteString("\"unclosed quote\n")
	_, err := parseImport("huge.csv", buf.Bytes())
	var ae *apperror.AppError
	if !errors.As(err, &ae) || ae.Reason != apperror.ReasonImportTooManyRows {
		t.Fatalf("expected IMPORT_TOO_MANY_ROWS before trailing garbage, got: %v", err)
	}
}
