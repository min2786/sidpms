-- Monday Meeting 삭제에 따른 DB 정리 (한 번만 실행, 되돌릴 수 없습니다)
-- Supabase → SQL Editor 에 붙여넣고 Run

-- 1) 저장된 회의록 문서와 녹음 담당자 설정 삭제
delete from public.pms_docs where col = 'meetings';
delete from public.pms_docs where col = 'settings' and id = 'meeting';

-- 2) 녹음 버킷 접근 정책 삭제
drop policy if exists pms_audio_auth on storage.objects;

-- 3) 녹음 파일 버킷(pms-audio)은 SQL이 아니라 화면에서 지웁니다.
--    Storage → pms-audio → Empty bucket → Delete bucket
--    (SQL로 storage.objects 를 직접 지우면 실제 파일이 남을 수 있습니다)

-- 4) (선택) 삭제 결과 확인: 둘 다 0 이면 정상
select count(*) as meetings_left from public.pms_docs where col = 'meetings';
