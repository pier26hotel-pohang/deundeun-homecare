# 든든홈케어 홈페이지

에어컨 전문 청소 예약 홈페이지 — Express + SQLite + 솔라피 SMS

## 실행 방법

### 1. 패키지 설치
```bash
npm install
```

### 2. 환경변수 설정
```bash
copy .env.example .env
```
`.env` 파일을 열어서 솔라피 API Key/Secret을 입력합니다.

**솔라피 API Key 발급:**
1. https://console.solapi.com 가입/로그인
2. 좌측 메뉴 → API Key 관리 → API Key 생성
3. 발급된 API Key와 API Secret을 `.env`에 붙여넣기
4. 발신번호 등록 (메뉴 → 발신번호 관리)

### 3. 서버 실행
```bash
# 일반 실행
npm start

# 개발 모드 (파일 변경 시 자동 재시작)
npm run dev
```

### 4. 접속
- **홈페이지:** http://localhost:3000
- **관리자 페이지:** http://localhost:3000/admin.html
  - 초기 비밀번호: `deundeun2024` (`.env`의 `ADMIN_KEY`로 변경 가능)

## 구조

```
든든홈케어/
├── server.js          # Express 서버 (API + SMS + DB)
├── package.json
├── .env               # 환경변수 (직접 생성)
├── .env.example       # 환경변수 예시
├── customers.db       # SQLite 고객 DB (자동 생성)
└── public/
    ├── index.html     # 메인 홈페이지
    ├── admin.html     # 관리자 페이지
    └── images/        # 시공 사례 사진
```

## 기능

- **홈페이지:** 서비스 소개, 전/후 사진 갤러리, 예약 폼
- **예약 접수 시:** 솔라피 SMS로 010-5623-6978에 즉시 알림
- **고객 DB:** SQLite에 예약 정보 누적 저장
- **관리자 페이지:** 고객 목록 조회·검색·상태 관리·CSV 내보내기
