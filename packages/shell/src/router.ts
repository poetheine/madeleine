// 셸이 라우터를 쓰는 단 한 곳 (plan-shell-package.md 5-2 · 정할 것 2 (가)). 패키지의 다른 파일은 react-router를 바로 부르지 않고 여기서 받는다.
// 셸은 라우터를 만들지 않는다 — 늘 쓰는 앱이 만들고(Madeleine은 데이터 라우터) 셸은 그 안에서 그려진다. 그래서 NavLink의 밝게 · aria-current · end와
// 데이터 라우터의 이동 막기(useBlocker)가 셸의 고리에도 그대로 걸린다. 2단계(라우터 없는 남의 페이지에 붙이는 웹 컴포넌트)에서는 이 파일을 갈아 끼운다
export { Link, NavLink, useLocation, useNavigate } from 'react-router'
