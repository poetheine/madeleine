import ceoJson from '@schemas/personas/ceo.json'
import directorJson from '@schemas/personas/director.json'
import parentJson from '@schemas/personas/parent.json'
import { asSpec, type PersonaSpec } from './types'

// 껍데기만 있는 페르소나들 (학생 · 부모 · 선생님 · 직장인).
// 모두 데이터다 — 컴포넌트 없음. 깊이 2는 "데이터가 오는 곳"으로 맞춘다 (research-neurolens-vs-notion 4-1)
// 민감한 정보(회사 자료 · 학생)는 원천 시스템에 두고 여기서는 다루지 않는다 (note · privacy)

// ── 학생: 같은 틀, 학교급 설정에 따라 화면 구성이 다르다 ──
type Level = 'elementary' | 'middle' | 'high' | 'university'
const STUDENT: Record<Level, Omit<PersonaSpec, 'id' | 'group' | 'app'>> = {
  elementary: {
    label: '초등학생',
    badge: '초',
    accent: '#d97706',
    scope: { label: '어디', items: [{ id: 'school', label: '학교', note: '알림장 · 시간표' }, { id: 'academy', label: '학원', note: '방과 후' }] },
    activities: [
      { path: '', label: '오늘', icon: 'sun' },
      { path: 'timetable', label: '시간표', icon: 'calendar' },
      { path: 'homework', label: '숙제', icon: 'pencil' },
      { path: 'supplies', label: '준비물', icon: 'shopping-bag' },
      { path: 'reading', label: '독서 기록', icon: 'book' },
      { path: 'diary', label: '그림일기', icon: 'image' },
    ],
    side: {
      label: '과목',
      items: [
        { path: 'subjects/korean', label: '국어' },
        { path: 'subjects/math', label: '수학' },
        { path: 'subjects/integrated', label: '통합 교과' },
        { path: 'subjects/english', label: '영어' },
      ],
    },
    tabs: ['알림장', '받아쓰기', '칭찬 스티커'],
    note: '보호자와 같이 보는 화면 — 글자 크게, 고를 것 적게',
  },
  middle: {
    label: '중학생',
    badge: '중',
    accent: '#059669',
    scope: { label: '어디', items: [{ id: 'school', label: '학교' }, { id: 'academy', label: '학원' }] },
    activities: [
      { path: '', label: '오늘', icon: 'sun' },
      { path: 'timetable', label: '시간표', icon: 'calendar' },
      { path: 'tasks', label: '수행평가', icon: 'clipboard' },
      { path: 'exams', label: '지필 시험', icon: 'file-check' },
      { path: 'plan', label: '학습 계획', icon: 'list-check' },
      { path: 'reading', label: '독서', icon: 'book' },
      { path: 'club', label: '동아리', icon: 'users' },
    ],
    side: {
      label: '과목',
      items: [
        { path: 'subjects/korean', label: '국어' },
        { path: 'subjects/english', label: '영어' },
        { path: 'subjects/math', label: '수학' },
        { path: 'subjects/science', label: '과학' },
        { path: 'subjects/social', label: '사회' },
        { path: 'subjects/history', label: '역사' },
      ],
    },
    tabs: ['수행평가 마감', '시험 범위', '학원 일정'],
    note: '할 일은 화면이 먼저 보여 준다 — 마감이 가까운 것부터',
  },
  high: {
    label: '고등학생',
    badge: '고',
    accent: '#4f46e5',
    scope: { label: '어디', items: [{ id: 'school', label: '학교' }, { id: 'academy', label: '학원' }, { id: 'online', label: '인강' }] },
    activities: [
      { path: '', label: '오늘', icon: 'sun' },
      { path: 'timetable', label: '시간표', icon: 'calendar' },
      { path: 'grades', label: '내신', icon: 'chart-bar' },
      { path: 'mock', label: '모의고사', icon: 'chart-line' },
      { path: 'record', label: '활동 기록', icon: 'id-card' },
      { path: 'admission', label: '입시 일정', icon: 'calendar-clock' },
      { path: 'plan', label: '학습 계획', icon: 'list-check' },
      { path: 'mistakes', label: '오답 노트', icon: 'note-sticky' },
    ],
    side: {
      label: '과목',
      items: [
        { path: 'subjects/korean', label: '국어' },
        { path: 'subjects/math', label: '수학' },
        { path: 'subjects/english', label: '영어' },
        { path: 'subjects/korean-history', label: '한국사' },
        { path: 'subjects/inquiry-1', label: '탐구 1' },
        { path: 'subjects/inquiry-2', label: '탐구 2' },
      ],
    },
    tabs: ['D-day', '모의고사 결과', '원서 일정'],
    note: '성적 · 기록은 학교 시스템이 원천 — 여기는 계획과 내 메모',
  },
  university: {
    label: '대학생',
    badge: '대',
    accent: '#7c3aed',
    scope: { label: '어디', items: [{ id: 'term', label: '이번 학기' }, { id: 'portal', label: '학교 포털', note: 'LMS' }] },
    activities: [
      { path: '', label: '오늘', icon: 'sun' },
      { path: 'courses', label: '강의', icon: 'book' },
      { path: 'assignments', label: '과제', icon: 'clipboard' },
      { path: 'exams', label: '시험', icon: 'file-check' },
      { path: 'credits', label: '학점', icon: 'chart-bar' },
      { path: 'activities', label: '대외활동', icon: 'trophy' },
      { path: 'career', label: '진로 · 취업', icon: 'briefcase' },
      { path: 'money', label: '용돈 · 장학금', icon: 'wallet' },
    ],
    side: {
      label: '수강',
      items: [
        { path: 'courses/major-required', label: '전공 필수' },
        { path: 'courses/major-elective', label: '전공 선택' },
        { path: 'courses/general', label: '교양' },
      ],
    },
    tabs: ['과제 마감', '시험 일정', '장학금 공지'],
    note: '수업 자료 원천은 LMS — 여기는 일정 · 과제 · 내 기록',
  },
}
const studentSpec = (level: Level): PersonaSpec => ({ id: `student-${level}`, group: '학생', app: 'cns', ...STUDENT[level] })

// ── 일 ──
const worker: PersonaSpec = {
  id: 'worker',
  label: '직장인',
  badge: '직',
  group: '일',
  accent: '#0e7490',
  app: 'cns',
  scope: { label: '어디', items: [{ id: 'work', label: '회사', note: '업무 · 일정' }, { id: 'growth', label: '자기계발', note: '공부 · 경력' }] },
  activities: [
    { path: '', label: '오늘', icon: 'home' },
    { path: 'tasks', label: '할 일', icon: 'list-check' },
    { path: 'meetings', label: '회의', icon: 'users' },
    { path: 'projects', label: '프로젝트', icon: 'briefcase' },
    { path: 'reports', label: '보고', icon: 'file-edit' },
    { path: 'leave', label: '휴가 · 근무', icon: 'calendar' },
    { path: 'career', label: '경력', icon: 'id-card' },
  ],
  side: {
    label: '업무',
    items: [
      { path: 'projects/active', label: '진행 중' },
      { path: 'projects/waiting', label: '답 기다림' },
      { path: 'projects/done', label: '마침' },
    ],
  },
  tabs: ['오늘 회의', '마감', '답 기다림'],
  note: '회사 자료는 회사 시스템에 — 여기는 내 일정 · 할 일 · 메모만',
  privacy: '회사 시스템 (여기 없음)',
}

const teacher: PersonaSpec = {
  id: 'teacher',
  label: '선생님',
  badge: '선',
  group: '일',
  accent: '#15803d',
  app: 'cns',
  scope: {
    label: '어디',
    items: [{ id: 'class', label: '우리 반', note: '학급' }, { id: 'subject', label: '교과', note: '수업' }, { id: 'school', label: '학교 업무' }],
  },
  activities: [
    { path: '', label: '오늘', icon: 'home' },
    { path: 'timetable', label: '시간표', icon: 'calendar' },
    { path: 'materials', label: '수업 자료', icon: 'folder' },
    { path: 'assessment', label: '평가', icon: 'file-check' },
    { path: 'class', label: '학급', icon: 'users' },
    { path: 'counseling', label: '상담', icon: 'comments' },
    { path: 'admin', label: '학교 업무', icon: 'stamp' },
    { path: 'training', label: '연수', icon: 'graduation-cap' },
  ],
  side: {
    label: '기록',
    items: [
      { path: 'class/journal', label: '학급 일지' },
      { path: 'materials/plan', label: '수업 계획' },
      { path: 'assessment/plan', label: '평가 계획' },
    ],
  },
  tabs: ['오늘 수업', '공문 마감', '학부모 상담'],
  note: '학생 개인 정보는 학교 시스템(NEIS)에 — 여기는 수업 준비 · 일정',
  privacy: 'NEIS (여기 없음)',
}

// ── 부모: 껍데기 스키마를 JSON으로 꺼냈다 (spec-parent-data 정한 것 4) → gliam 루트 schemas/personas/parent.json ──
// 식단 · 가족 · 설정 화면은 페이지 스키마(schemas/pages/parent/*.json)가 그린다
const parent = asSpec(parentJson, 'schemas/personas/parent.json')

// ── CEO: 사용자의 1인 회사 자리 (docs/plan/plan-ceo-keyword-board.md 4절, #44). 껍데기 JSON → schemas/personas/ceo.json ──
// 활동 여섯 중 키워드만 내용이 붙을 자리 (덩이 2부터 페이지 스키마 schemas/pages/ceo/). 나머지는 빈 화면
const ceo = asSpec(ceoJson, 'schemas/personas/ceo.json')

// ── Director: 스튜디오를 이끄는 자리 (#220). 세션 기록을 따로 모아 보려고 — 활동은 열리는 것만. 껍데기 JSON → schemas/personas/director.json ──
const director = asSpec(directorJson, 'schemas/personas/director.json')

export const SPECS: PersonaSpec[] = [
  ceo,
  director,
  worker,
  teacher,
  studentSpec('elementary'),
  studentSpec('middle'),
  studentSpec('high'),
  studentSpec('university'),
  parent,
]
