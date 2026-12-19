package loaders

import (
	"context"
	"fmt"
	"sync"
	"sync/atomic"
	"testing"

	"github.com/steph-dm/MyUta/backend/internal/storage"
)

type stubStore struct {
	storage.Store
	songCalls atomic.Int32
}

func (s *stubStore) SongsByIDs(_ context.Context, _ string, ids []string) ([]*storage.Song, error) {
	s.songCalls.Add(1)
	out := make([]*storage.Song, 0, len(ids))
	for _, id := range ids {
		out = append(out, &storage.Song{ID: id, Title: "Song " + id})
	}
	return out, nil
}

func TestLoaderBatchesConcurrentReads(t *testing.T) {
	st := &stubStore{}
	l := New(st, "user-1")

	const n = 50
	thunks := make([]func() (*storage.Song, error), n)
	for i := range n {
		thunks[i] = l.SongByID.Load(context.Background(), fmt.Sprintf("s-%d", i))
	}
	var wg sync.WaitGroup
	for i := range n {
		wg.Add(1)
		go func(idx int) {
			defer wg.Done()
			song, err := thunks[idx]()
			if err != nil || song.ID != fmt.Sprintf("s-%d", idx) {
				t.Errorf("song %d: %v %v", idx, song, err)
			}
		}(i)
	}
	wg.Wait()
	if calls := st.songCalls.Load(); calls != 1 {
		t.Fatalf("expected 1 batched store call for %d concurrent loads, got %d", n, calls)
	}
}
