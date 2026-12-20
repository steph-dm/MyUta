param([ValidateSet("start","smoke","record","matrix","rehearse","browser","race","test","stop","refresh","seed","check")][string]$Action="check",[ValidatePattern("^utaqa[a-f0-9]{8}$")][string]$Project)
$ErrorActionPreference="Stop"
$PSNativeCommandUseErrorActionPreference=$true
if(!$Project){throw "Supply -Project utaqa followed by eight random hex digits"}
function Confirm-Root {
 if((Resolve-Path -LiteralPath (git rev-parse --show-toplevel)).Path -ne $PSScriptRoot -or $PWD.Path -ne $PSScriptRoot){throw "Run from repository root"}
 git merge-base --is-ancestor 706127a4c42e3dd04273ad2728ce959a3eb9d514 HEAD
 if($LASTEXITCODE -ne 0){throw "Baseline missing"}
}
Confirm-Root
foreach($key in @('COMPOSE_FILE','COMPOSE_PROFILES','COMPOSE_PROJECT_NAME','COMPOSE_ENV_FILES','MYUTA_BROWSER_TEST','DATABASE_URL','TEST_DATABASE_URL','GOOGLE_CLIENT_ID','GOOGLE_CLIENT_SECRET','SMTP_HOST','ANTHROPIC_API_KEY','YOUTUBE_API_KEY','JWT_SECRET','APP_ENV','CORS_ORIGINS','FRONTEND_URL')){
 [Environment]::SetEnvironmentVariable($key,$null,'Process')
}
$env:QA_DB=[guid]::NewGuid().ToString("N")
$env:QA_KEY=[guid]::NewGuid().ToString("N")+[guid]::NewGuid().ToString("N")
function Invoke-Stack {docker compose --env-file $empty -f compose.qa.yaml -p $Project @args}
function Invoke-Sql($sql){docker exec "$Project-db-1" psql -XAt -v ON_ERROR_STOP=1 -U qa -d rehearsal -c $sql}
function Confirm-Database {
 Confirm-Root
 $labels=docker inspect --format '{{json .Config.Labels}}' "$Project-db-1" | ConvertFrom-Json
 if($labels.'com.docker.compose.project' -ne $Project -or $labels.'com.docker.compose.project.working_dir' -ne $PSScriptRoot -or $labels.'com.docker.compose.service' -ne 'db' -or (docker port "$Project-db-1" 5432) -ne '127.0.0.1:55471'){throw "Wrong project"}
 if((Invoke-Sql "select current_database()||':'||current_user") -ne 'rehearsal:qa'){throw "Wrong DB"}
}
$empty=New-TemporaryFile
try {
 if($Action -eq 'start'){
  if(docker ps -aq --filter "label=com.docker.compose.project=$Project"){throw "Project exists"}
  foreach($port in 3197,55471){
   if(Get-NetTCPConnection -State Listen -LocalPort $port -ErrorAction SilentlyContinue){throw "QA port already occupied"}
  }
  Invoke-Stack up -d db
  for($i=0;$i -lt 30;$i++){
   if((docker inspect --format '{{.State.Health.Status}}' "$Project-db-1") -eq 'healthy'){break}
   Start-Sleep 1
  }
  Confirm-Database
  if((Invoke-Sql "select count(*) from pg_tables where schemaname='public'") -ne '0'){throw "Not empty"}
  Invoke-Stack up -d --build backend web
 }
 Confirm-Database
 if($Action -in 'matrix','record','smoke'){
  if((docker port "$Project-web-1" 8080) -ne '127.0.0.1:3197'){throw "Wrong web port"}
  $env:MYUTA_QA_PROJECT=$Project
  if($Action -eq 'smoke'){
   $shots=New-Item -ItemType Directory -Path (Join-Path ([IO.Path]::GetTempPath()) ([guid]::NewGuid().ToString("N")))
   Set-Location -LiteralPath $shots.FullName
   node (Join-Path $PSScriptRoot 'frontend/e2e/smoke.mjs')
   return
  }
  if($Action -eq 'record'){python frontend/e2e/record.py;return}
  python frontend/e2e/layout.py
  return
 }
 if($Action -eq 'rehearse'){
  # No restore into an existing DB. Keep this separate from the preview.
  $copy='copy_'+[guid]::NewGuid().ToString("N")
  docker exec "$Project-db-1" createdb -U qa $copy
  Confirm-Database
  docker exec "$Project-db-1" sh -ec 'pg_dump -U qa -Fc --exclude-table-data=sessions --exclude-table-data=auth_tokens --exclude-table-data=google_requests rehearsal > /tmp/qa.dump && pg_restore -U qa -e -d "$1" /tmp/qa.dump' sh $copy
  if((docker exec "$Project-db-1" psql -XAt -U qa -d $copy -c "select current_database()") -ne $copy){throw "Wrong copy"}
  Get-Content -Raw -Encoding utf8 docs/qa/fixtures.sql | docker exec -i "$Project-db-1" psql -X -U qa -d $copy -v ON_ERROR_STOP=1
  return
 }
 if($Action -eq 'stop'){Invoke-Stack down;return}
 if($Action -in 'test','browser','race','refresh'){
  $env:QA_DB=([string](docker inspect --format '{{range .Config.Env}}{{println .}}{{end}}' "$Project-db-1" | Where-Object {$_ -like 'POSTGRES_PASSWORD=*'} | Select-Object -First 1)) -replace '^POSTGRES_PASSWORD=',''
  if($env:QA_DB -notmatch '^[a-f0-9]{32}$'){throw "Invalid disposable credential"}
  if($Action -eq 'refresh'){Invoke-Stack up -d --build backend web;return}
  $env:TEST_DATABASE_URL="postgres://qa:$env:QA_DB@127.0.0.1:55471/postgres?sslmode=disable"
  $env:DATABASE_URL="postgres://qa:$env:QA_DB@127.0.0.1:55471/rehearsal?sslmode=disable"
  if($Action -eq 'race'){
   $env:TEST_DATABASE_URL="postgres://qa:$env:QA_DB@db:5432/postgres?sslmode=disable"
   docker run --rm --network "${Project}_default" --env TEST_DATABASE_URL --mount "type=bind,source=$PSScriptRoot\backend,target=/src,readonly" -w /src golang:1.26.12-bookworm go test -race -count=1 -tags integration ./...
   return
  }
  if(Test-Path -LiteralPath backend/.env){throw "QA requires no backend/.env"}
  Set-Location -LiteralPath backend
  if($Action -eq 'browser'){
   $env:MYUTA_BROWSER_TEST="1"
   go test -count=1 -tags integration -run '^TestGoogleFlow$' ./internal/app
   return
  }
  go test -count=1 -tags integration ./...
  return
 }
 if($Action -in 'start','seed'){
  for($i=0;$i -lt 45;$i++){
   if((docker inspect --format '{{.State.Health.Status}}' "$Project-backend-1") -eq 'healthy'){break}
   Start-Sleep 1
  }
  Confirm-Database
  if((Invoke-Sql "select count(*) from users") -ne '0'){throw "Already populated"}
  Get-Content -Raw -Encoding utf8 backend/seed_test_data.sql | docker exec -i "$Project-db-1" psql -Xq -v ON_ERROR_STOP=1 -U qa -d rehearsal
 }
}finally{Set-Location -LiteralPath $PSScriptRoot;Remove-Item -LiteralPath $empty.FullName}
