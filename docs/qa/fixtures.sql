-- Only via qa.ps1 rehearse. Require a separately restored synthetic database.
BEGIN;
DO $$
BEGIN
 IF current_database() !~ '^copy_[0-9a-f]{32}$' OR current_user <> 'qa'
 OR EXISTS(SELECT FROM sessions) OR EXISTS(SELECT FROM auth_tokens)
 OR EXISTS(SELECT FROM google_requests) OR (SELECT count(*) FROM reviews WHERE user_id='a1b2c3d4-0000-4000-8000-000000000001')<>53
 THEN RAISE EXCEPTION 'Not a clean QA restore'; END IF;
END $$;
CREATE TEMP TABLE sizes AS SELECT gen_random_uuid() uid, gen_random_uuid() aid, gen_random_uuid() sid, n
FROM unnest(ARRAY[0,1,12,90,365,5100]) n;
INSERT INTO users(id,email,name,password_hash,language)
 SELECT uid,n||'@example.invalid','歌手 '||n,u.password_hash,'ja'
 FROM sizes CROSS JOIN users u WHERE u.email='taro.tanaka@example.com';
INSERT INTO artists(id,name,user_id) SELECT aid,'Ｍｙ歌手・カラオケ',uid FROM sizes;
INSERT INTO songs(id,title,artist_id,user_id,genres) SELECT sid,'夜のうた／Song',aid,uid,'{ANIME}' FROM sizes;
INSERT INTO reviews(user_id,song_id,performed_on,score,machine_type,issues,notes,key_change,variant,created_at)
 SELECT uid,sid,current_date-(CASE WHEN n=90 THEN 500 ELSE i/12 END),
 CASE WHEN i=1 THEN 0 ELSE 80+(i%20)*0.987 END,
 (ARRAY['DAM','JOYSOUND','KSTAGE'])[1+i%3],'{}',repeat('音楽',80),i%5-2,
 CASE WHEN i%3=2 THEN 'Hard' END, TIMESTAMPTZ '2026-12-17 00:00:00+09'-(i/2)*interval '1 minute'
 FROM sizes CROSS JOIN LATERAL generate_series(1,n) i;
COMMIT;
ANALYZE reviews;
SELECT n,count(r.id) FROM sizes LEFT JOIN reviews r ON r.user_id=uid GROUP BY n ORDER BY n;
SELECT uid AS frequent FROM sizes WHERE n=5100 \gset
EXPLAIN (ANALYZE,BUFFERS) SELECT * FROM reviews WHERE user_id=:'frequent'
 ORDER BY performed_on DESC,created_at DESC,id DESC LIMIT 25;
EXPLAIN (ANALYZE,BUFFERS) SELECT * FROM reviews WHERE user_id=:'frequent'
 AND machine_type='KSTAGE' ORDER BY score DESC,performed_on DESC,created_at DESC,id DESC LIMIT 25;
