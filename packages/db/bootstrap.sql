-- neurolens DB와 계정 만들기 (명세 4절). 사용자가 자기 터미널에서 슈퍼유저(postgres)로 한 번만 돌린다.
--
-- Windows에서는 (PowerShell):
--
--   chcp 65001
--   $env:PGCLIENTENCODING = 'UTF8'
--   & 'C:\Program Files\PostgreSQL\18\bin\psql.exe' -U postgres -f packages\db\bootstrap.sql
--
--   PGCLIENTENCODING=UTF8이 꼭 필요하다: 한국어 콘솔 기본(UHC)으로 붙으면 서버가 변환 라이브러리 utf8_and_uhc.dll을 부르는데,
--   Windows의 앱 제어 정책(Smart App Control)이 그 DLL을 막으면 접속이 실패한다
--
-- 맥에서는 (zsh, 터미널이 이미 UTF-8이라 위 Windows의 앞 두 줄은 필요 없다):
--
--   psql -d postgres -f packages/db/bootstrap.sql
--
--   PATH에 없으면 Homebrew 자리를 그대로 적는다 — Intel 맥 /usr/local/opt/postgresql@18/bin/psql · Apple 칩 /opt/homebrew/opt/postgresql@18/bin/psql
--   Homebrew는 postgres 슈퍼유저를 만들지 않고 사용자의 OS 계정 이름으로 만든다 → -U postgres가 아니라 -d postgres로 붙는다
--
-- 중간에 비밀번호를 묻는다: neurolens 새 비밀번호(두 번) → code 새 비밀번호(두 번).
-- (Windows에서는 맨 앞에 postgres 접속 비밀번호를 한 번 더 묻는다. 맥은 소켓으로 붙는 사용자의 OS 계정만 trust라 묻지 않는다 — pg_hba.conf)
-- 비밀번호는 이 파일 · 명령 · git 어디에도 남지 않는다 (\password가 암호화해서 보낸다)
--
-- 계정
--   neurolens: DB 주인. API 서버 · 들여오기 · 마이그레이션이 쓴다 (읽기 · 쓰기)
--   code:      에이전트(Claude Code)가 psql로 볼 때. 읽기만 (SELECT). 앞으로 생길 표에도 자동으로

\set ON_ERROR_STOP on

CREATE ROLE neurolens LOGIN;
CREATE ROLE code LOGIN;
\echo '── neurolens 계정의 새 비밀번호'
\password neurolens
\echo '── code 계정의 새 비밀번호 (Claude Code가 읽기에 쓴다)'
\password code

CREATE DATABASE neurolens OWNER neurolens ENCODING 'UTF8' TEMPLATE template0;

\connect neurolens

-- 아무나 접속 · public에 표 만들기 못 하게. 두 계정만 접속
REVOKE ALL ON DATABASE neurolens FROM PUBLIC;
GRANT CONNECT ON DATABASE neurolens TO neurolens, code;
REVOKE CREATE ON SCHEMA public FROM PUBLIC;

-- 페르소나마다 이름 공간 하나: 작가 = writer (명세 4절)
CREATE SCHEMA writer AUTHORIZATION neurolens;
GRANT USAGE ON SCHEMA writer TO code;
-- neurolens가 앞으로 writer에 만드는 표 · 보기 · 순번은 code가 읽을 수 있게
ALTER DEFAULT PRIVILEGES FOR ROLE neurolens IN SCHEMA writer GRANT SELECT ON TABLES TO code;
ALTER DEFAULT PRIVILEGES FOR ROLE neurolens IN SCHEMA writer GRANT SELECT ON SEQUENCES TO code;

-- code는 읽기 전용 거래가 기본 (권한이 실수로 넓어져도 한 번 더 막음)
ALTER ROLE code SET default_transaction_read_only = on;

\echo '── 끝: neurolens DB · neurolens · code 계정 · writer 이름 공간'
