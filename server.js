require('dotenv').config();
const express = require('express');
const Database = require('better-sqlite3');
const axios = require('axios');
const crypto = require('crypto');
const cors = require('cors');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;

// ─── 미들웨어 ─────────────────────────────────────────────────
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(express.static(path.join(__dirname, 'public')));

// ─── SQLite 초기화 ────────────────────────────────────────────
// Railway Volume 마운트 시 DB_PATH 환경변수로 경로 지정 가능
const dbPath = process.env.DB_PATH || path.join(__dirname, 'customers.db');
const db = new Database(dbPath);

db.exec(`
  CREATE TABLE IF NOT EXISTS customers (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    name        TEXT    NOT NULL,
    phone       TEXT    NOT NULL,
    address     TEXT,
    service     TEXT,
    ac_type     TEXT,
    ac_count    INTEGER DEFAULT 1,
    preferred_date TEXT,
    message     TEXT,
    status      TEXT    DEFAULT '신규',
    created_at  DATETIME DEFAULT (datetime('now', 'localtime'))
  );
`);

// ─── Solapi SMS 발송 ──────────────────────────────────────────
async function sendSMS(toPhone, messageBody) {
  const apiKey    = process.env.SOLAPI_API_KEY;
  const apiSecret = process.env.SOLAPI_API_SECRET;
  const fromPhone = process.env.SOLAPI_FROM_PHONE || '01056236978';

  if (!apiKey || !apiSecret) {
    console.warn('[SMS] SOLAPI_API_KEY 또는 SOLAPI_API_SECRET 미설정 — SMS 발송 생략');
    return { skipped: true };
  }

  const date      = new Date().toISOString();
  const salt      = crypto.randomBytes(16).toString('hex');
  const signature = crypto
    .createHmac('sha256', apiSecret)
    .update(date + salt)
    .digest('hex');

  const payload = {
    message: {
      to:   toPhone,
      from: fromPhone,
      text: messageBody,
    },
  };

  const response = await axios.post(
    'https://api.solapi.com/messages/v4/send',
    payload,
    {
      headers: {
        Authorization: `HMAC-SHA256 apiKey=${apiKey}, date=${date}, salt=${salt}, signature=${signature}`,
        'Content-Type': 'application/json',
      },
    }
  );
  return response.data;
}

// ─── 예약 접수 API ────────────────────────────────────────────
app.post('/api/reservation', async (req, res) => {
  const { name, phone, address, service, ac_type, ac_count, preferred_date, message } = req.body;

  if (!name || !phone) {
    return res.status(400).json({ success: false, error: '이름과 연락처는 필수입니다.' });
  }

  // 고객 DB 저장
  const stmt = db.prepare(`
    INSERT INTO customers (name, phone, address, service, ac_type, ac_count, preferred_date, message)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const result = stmt.run(name, phone, address || '', service || '', ac_type || '', ac_count || 1, preferred_date || '', message || '');
  const customerId = result.lastInsertRowid;

  // 사장님께 SMS 발송
  const smsText = [
    `[든든홈케어] 새 예약문의`,
    `고객명: ${name}`,
    `연락처: ${phone}`,
    `서비스: ${service || '-'}`,
    `에어컨 종류: ${ac_type || '-'} / ${ac_count || 1}대`,
    `희망날짜: ${preferred_date || '-'}`,
    `주소: ${address || '-'}`,
    message ? `메모: ${message}` : null,
  ].filter(Boolean).join('\n');

  let smsSent = false;
  try {
    const smsResult = await sendSMS(process.env.OWNER_PHONE || '01056236978', smsText);
    smsSent = !smsResult.skipped;
    console.log('[SMS] 발송 완료:', smsResult);
  } catch (err) {
    console.error('[SMS] 발송 실패:', err.response?.data || err.message);
  }

  res.json({ success: true, customerId, smsSent });
});

// ─── 관리자: 고객 목록 조회 ───────────────────────────────────
app.get('/api/customers', (req, res) => {
  const adminKey = req.headers['x-admin-key'];
  if (adminKey !== (process.env.ADMIN_KEY || 'deundeun2024')) {
    return res.status(401).json({ error: '인증 필요' });
  }

  const { search, status, page = 1, limit = 50 } = req.query;
  let query = 'SELECT * FROM customers WHERE 1=1';
  const params = [];

  if (search) {
    query += ' AND (name LIKE ? OR phone LIKE ? OR address LIKE ?)';
    params.push(`%${search}%`, `%${search}%`, `%${search}%`);
  }
  if (status) {
    query += ' AND status = ?';
    params.push(status);
  }

  const total = db.prepare(`SELECT COUNT(*) as cnt FROM customers WHERE 1=1${search ? ' AND (name LIKE ? OR phone LIKE ? OR address LIKE ?)' : ''}${status ? ' AND status = ?' : ''}`).get(...params).cnt;

  query += ' ORDER BY created_at DESC LIMIT ? OFFSET ?';
  params.push(Number(limit), (Number(page) - 1) * Number(limit));

  const customers = db.prepare(query).all(...params);
  res.json({ customers, total, page: Number(page), limit: Number(limit) });
});

// ─── 관리자: 고객 상태 변경 ───────────────────────────────────
app.patch('/api/customers/:id', (req, res) => {
  const adminKey = req.headers['x-admin-key'];
  if (adminKey !== (process.env.ADMIN_KEY || 'deundeun2024')) {
    return res.status(401).json({ error: '인증 필요' });
  }

  const { status } = req.body;
  db.prepare('UPDATE customers SET status = ? WHERE id = ?').run(status, req.params.id);
  res.json({ success: true });
});

// ─── 관리자: 고객 통계 ────────────────────────────────────────
app.get('/api/stats', (req, res) => {
  const adminKey = req.headers['x-admin-key'];
  if (adminKey !== (process.env.ADMIN_KEY || 'deundeun2024')) {
    return res.status(401).json({ error: '인증 필요' });
  }

  const total       = db.prepare("SELECT COUNT(*) as cnt FROM customers").get().cnt;
  const thisMonth   = db.prepare("SELECT COUNT(*) as cnt FROM customers WHERE strftime('%Y-%m', created_at) = strftime('%Y-%m', 'now', 'localtime')").get().cnt;
  const byStatus    = db.prepare("SELECT status, COUNT(*) as cnt FROM customers GROUP BY status").all();
  const byService   = db.prepare("SELECT service, COUNT(*) as cnt FROM customers GROUP BY service ORDER BY cnt DESC").all();

  res.json({ total, thisMonth, byStatus, byService });
});

// SPA fallback
app.get('*', (req, res) => {
  if (req.path.startsWith('/admin')) {
    res.sendFile(path.join(__dirname, 'public', 'admin.html'));
  } else {
    res.sendFile(path.join(__dirname, 'public', 'index.html'));
  }
});

app.listen(PORT, () => {
  console.log(`\n✅ 든든홈케어 서버 실행 중: http://localhost:${PORT}`);
  console.log(`   관리자 페이지: http://localhost:${PORT}/admin.html\n`);
});
