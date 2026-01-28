const express = require('express');
const cors = require('cors');
const fs = require('fs');
const fsp = require('fs').promises;
const path = require('path');
const bcrypt = require('bcryptjs');

const app = express();
const PORT = process.env.PORT || 3000;

// Paths
const DATA_DIR = path.join(__dirname, 'data');
const USERS_FILE = path.join(DATA_DIR, 'users.json');

// Middleware
app.use(cors());
app.use(express.json());
app.use(express.static('public'));

// ---------- File utilities ----------

// Ensure data directory and users.json exist
async function ensureDataFile() {
  await fsp.mkdir(DATA_DIR, { recursive: true });
  if (!fs.existsSync(USERS_FILE)) {
    await fsp.writeFile(USERS_FILE, JSON.stringify({ users: [] }, null, 2), 'utf8');
  }
}

// Safely read users.json; if malformed, back it up and reset to empty
async function readUsers() {
  await ensureDataFile();
  try {
    const raw = await fsp.readFile(USERS_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.users)) {
      throw new Error('Malformed users file structure');
    }
    return parsed;
  } catch (e) {
    console.error('Error reading users.json:', e.message);
    // Backup malformed file
    const backupName = `users.backup.${Date.now()}.json`;
    const backupPath = path.join(DATA_DIR, backupName);
    try {
      const raw = await fsp.readFile(USERS_FILE, 'utf8').catch(() => '{}');
      await fsp.writeFile(backupPath, raw, 'utf8');
    } catch (_) {}
    // Reset to empty
    const empty = { users: [] };
    await fsp.writeFile(USERS_FILE, JSON.stringify(empty, null, 2), 'utf8');
    return empty;
  }
}

// Atomic write: write to temp file then rename
async function atomicWriteUsers(dataObj) {
  const tempPath = `${USERS_FILE}.tmp`;
  const json = JSON.stringify(dataObj, null, 2);
  await fsp.writeFile(tempPath, json, 'utf8');
  await fsp.rename(tempPath, USERS_FILE);
}

// ---------- Validation helpers ----------

function validateSignup(body) {
  const errors = [];
  const required = [
    'firstName',
    'lastName',
    'email',
    'phone',
    'country',
    'city',
    'username',
    'password',
    'confirmPassword',
    'bio'
  ];
  required.forEach((key) => {
    if (!body[key] || String(body[key]).trim() === '') {
      errors.push(`${key} is required`);
    }
  });

  if (body.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(body.email)) {
    errors.push('email is invalid');
  }
  if (body.phone && !/^[+]?[\d\s-]{7,20}$/.test(body.phone)) {
    errors.push('phone is invalid');
  }
  if (body.username && body.username.length < 3) {
    errors.push('username must be at least 3 characters');
  }

  const password = body.password || '';
  const confirmPassword = body.confirmPassword || '';
  const pwChecks = [
    { test: /.{8,}/.test(password), msg: 'password must be at least 8 characters' },
    { test: /[A-Z]/.test(password), msg: 'password must include an uppercase letter' },
    { test: /[a-z]/.test(password), msg: 'password must include a lowercase letter' },
    { test: /\d/.test(password), msg: 'password must include a number' },
    { test: /[^A-Za-z0-9]/.test(password), msg: 'password must include a symbol' }
  ];
  pwChecks.forEach(c => { if (!c.test) errors.push(c.msg); });
  if (password !== confirmPassword) {
    errors.push('password and confirmPassword must match');
  }

  return errors;
}

// ---------- ID & uniqueness helpers ----------

// Generate unique ID: USR-{timestamp}-{4hex}
function generateId() {
  const ts = Date.now();
  const rand = Math.floor(Math.random() * 0xFFFF).toString(16).toUpperCase().padStart(4, '0');
  return `USR-${ts}-${rand}`;
}

function emailExists(users, email) {
  const needle = String(email).trim().toLowerCase();
  return users.some(u => String(u.email).trim().toLowerCase() === needle);
}

function idExists(users, id) {
  return users.some(u => u.id === id);
}

// ---------- Routes ----------

app.post('/signup', async (req, res) => {
  try {
    // Validate input
    const errors = validateSignup(req.body);
    if (errors.length > 0) {
      return res.status(400).json({ ok: false, message: 'Validation failed', errors });
    }

    // Load existing users
    const store = await readUsers();
    const users = store.users;

    // Enforce unique email
    if (emailExists(users, req.body.email)) {
      return res.status(409).json({
        ok: false,
        message: 'Email already exists',
        errors: ['email already exists']
      });
    }

    // Hash password
    const passwordHash = await bcrypt.hash(req.body.password, 10);

    // Generate unique ID
    let id = generateId();
    while (idExists(users, id)) {
      id = generateId();
    }

    // Build user record
    const nowISO = new Date().toISOString();
    const {
      firstName, lastName, email, phone, country, city, username, bio, theme
    } = req.body;

    const newUser = {
      id,
      firstName: String(firstName).trim(),
      lastName: String(lastName).trim(),
      email: String(email).trim(),
      phone: String(phone).trim(),
      country: String(country).trim(),
      city: String(city).trim(),
      username: String(username).trim(),
      bio: String(bio).trim(),
      theme: theme ? String(theme).trim() : undefined,
      passwordHash,
      createdAt: nowISO
    };

    // Append and persist
    const nextStore = { users: [...users, newUser] };
    await atomicWriteUsers(nextStore);

    // Success response
    return res.json({
      ok: true,
      message: 'Signup successful',
      id: newUser.id,
      createdAt: newUser.createdAt
    });
  } catch (e) {
    console.error('Signup error:', e);
    return res.status(500).json({
      ok: false,
      message: 'Internal server error'
    });
  }
});

// Health route
app.get('/health', (req, res) => {
  res.json({ status: 'ok' });
});

app.listen(PORT, () => {
  console.log(`Server running at http://localhost:${PORT}`);
});
