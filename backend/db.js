const sqlite3 = require('sqlite3').verbose();
const path = require('path');
const bcrypt = require('bcryptjs');

const dbPath = process.env.ENDOVISION_DB_PATH
  ? path.resolve(process.env.ENDOVISION_DB_PATH)
  : path.resolve(__dirname, 'endovision.db');
const db = new sqlite3.Database(dbPath, (err) => {
  if (err) {
    console.error('Database connection error:', err.message);
  } else {
    console.log('Connected to SQLite database at:', dbPath);
  }
});

// Initialize database schema
db.serialize(() => {
  // 1. Users Table
  db.run(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      email TEXT UNIQUE NOT NULL,
      password TEXT NOT NULL,
      tokenVersion INTEGER DEFAULT 0
    )
  `);
  db.run(`ALTER TABLE users ADD COLUMN tokenVersion INTEGER DEFAULT 0`, () => {});

  // 2. Profiles Table
  db.run(`
    CREATE TABLE IF NOT EXISTS profiles (
      userId INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      age TEXT,
      gender TEXT,
      phone TEXT,
      hospital TEXT,
      specialization TEXT,
      experience TEXT,
      avatar TEXT,
      FOREIGN KEY (userId) REFERENCES users(id) ON DELETE CASCADE
    )
  `);

  // Alter table to add avatar if it doesn't exist (for existing databases)
  db.run(`ALTER TABLE profiles ADD COLUMN avatar TEXT`, (err) => {
    // Ignore error if column already exists
  });

  // 3. Analyses Table (X-ray Scan Records)
  db.run(`
    CREATE TABLE IF NOT EXISTS analyses (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      userId INTEGER,
      patientId TEXT NOT NULL,
      patientName TEXT,
      age TEXT,
      gender TEXT,
      previousTreatments TEXT,
      toothInfo TEXT NOT NULL,
      isCorrect INTEGER DEFAULT 1, -- 1 = Yes (AI Validated), 0 = No (Alert/Error)
      badgeText TEXT,
      confidence REAL NOT NULL,
      riskLevel TEXT NOT NULL, -- Low, Medium, High
      imageUrl TEXT,
      overlayUrl TEXT,
      maxProbability REAL,
      diagnoses TEXT, -- JSON string of detailed findings
      experimentalSegmentation TEXT, -- JSON string for experimental U-Net output
      createdAt DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (userId) REFERENCES users(id) ON DELETE CASCADE
    )
  `);

  // Alter analyses table to add new patient/segmentation fields if they don't exist
  db.run(`ALTER TABLE analyses ADD COLUMN patientName TEXT`, () => {});
  db.run(`ALTER TABLE analyses ADD COLUMN age TEXT`, () => {});
  db.run(`ALTER TABLE analyses ADD COLUMN gender TEXT`, () => {});
  db.run(`ALTER TABLE analyses ADD COLUMN previousTreatments TEXT`, () => {});
  db.run(`ALTER TABLE analyses ADD COLUMN overlayUrl TEXT`, () => {});
  db.run(`ALTER TABLE analyses ADD COLUMN maxProbability REAL`, () => {});
  db.run(`ALTER TABLE analyses ADD COLUMN experimentalSegmentation TEXT`, () => {});

  // 4. Notifications Table
  db.run(`
    CREATE TABLE IF NOT EXISTS notifications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      userId INTEGER,
      text TEXT NOT NULL,
      type TEXT NOT NULL, -- info, warning, success
      read INTEGER DEFAULT 0, -- 0 = Unread, 1 = Read
      createdAt DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (userId) REFERENCES users(id) ON DELETE CASCADE
    )
  `);

  // 5. Settings Table
  db.run(`
    CREATE TABLE IF NOT EXISTS settings (
      userId INTEGER PRIMARY KEY,
      notificationsEnabled INTEGER DEFAULT 1,
      theme TEXT DEFAULT 'default',
      language TEXT DEFAULT 'en',
      toothSystem TEXT DEFAULT 'FDI',
      aiThreshold INTEGER DEFAULT 75,
      FOREIGN KEY (userId) REFERENCES users(id) ON DELETE CASCADE
    )
  `);

  // 6. Verification Codes Table
  db.run(`
    CREATE TABLE IF NOT EXISTS verification_codes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      email TEXT NOT NULL,
      code TEXT NOT NULL,
      attempts INTEGER DEFAULT 0,
      expiresAt DATETIME NOT NULL
    )
  `);
  db.run(`ALTER TABLE verification_codes ADD COLUMN attempts INTEGER DEFAULT 0`, () => {});

  // --- SEEDING DEFAULT USER & DATA (Dev/Demo only) ---
  const shouldSeedDemo = process.env.ENABLE_DEMO_SEED === 'true' || process.env.NODE_ENV !== 'production';
  const defaultEmail = 'doctor@endovision.ai';
  if (!shouldSeedDemo) {
    console.log('Production mode: automatic demo user seeding disabled.');
  } else db.get('SELECT id FROM users WHERE email = ?', [defaultEmail], async (err, row) => {
    if (err) {
      console.error('Error querying users:', err);
      return;
    }
    if (!row) {
      console.log('Seeding default doctor profile...');
      const hashedPassword = await bcrypt.hash('password123', 10);
      
      // Insert User
      db.run('INSERT INTO users (email, password) VALUES (?, ?)', [defaultEmail, hashedPassword], function(err) {
        if (err) {
          console.error('Failed to seed user:', err);
          return;
        }
        const userId = this.lastID;

        // Insert Profile
        db.run(`
          INSERT INTO profiles (userId, name, age, gender, phone, hospital, specialization, experience)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        `, [
          userId,
          'Dr. Julian Reed',
          '38',
          'Male',
          '+1 (555) 000-0000',
          'City Dental Hospital',
          'Rotary Endodontics',
          '12'
        ]);

        // Insert Settings
        db.run('INSERT INTO settings (userId) VALUES (?)', [userId]);

        // Insert Mock Analyses (History)
        const mockAnalyses = [
          {
            patientId: '8210',
            toothInfo: 'Tooth 14',
            isCorrect: 1,
            badgeText: 'AI Validated',
            confidence: 94.5,
            riskLevel: 'Low',
            diagnoses: JSON.stringify([
              { finding: 'Root canal obturation status', status: 'Optimal', details: 'Perfect sealing at apex within 0.5-1.0mm range.' },
              { finding: 'Procedural errors', status: 'None', details: 'No ledges, perforations, or file separations detected.' }
            ])
          },
          {
            patientId: '7942',
            toothInfo: 'Tooth 03',
            isCorrect: 0,
            badgeText: 'Underfilling Risk',
            confidence: 68.2,
            riskLevel: 'High',
            diagnoses: JSON.stringify([
              { finding: 'Root canal obturation status', status: 'Underfilled', details: 'Obturation is short of the apex by 2.5mm.' },
              { finding: 'Ledge formation', status: 'Detected', details: 'Ledge created in apical third of mesiobuccal canal.' }
            ])
          },
          {
            patientId: '8103',
            toothInfo: 'Tooth 31',
            isCorrect: 1,
            badgeText: 'AI Validated',
            confidence: 88.0,
            riskLevel: 'Low',
            diagnoses: JSON.stringify([
              { finding: 'Root canal obturation status', status: 'Optimal', details: 'Fills properly to working length.' },
              { finding: 'Instrument stress', status: 'Mild', details: 'Curvature of canal might put stress on files. No separations.' }
            ])
          }
        ];

        mockAnalyses.forEach((a) => {
          db.run(`
            INSERT INTO analyses (userId, patientId, toothInfo, isCorrect, badgeText, confidence, riskLevel, diagnoses)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
          `, [userId, a.patientId, a.toothInfo, a.isCorrect, a.badgeText, a.confidence, a.riskLevel, a.diagnoses]);
        });

        // Insert Mock Notifications
        const mockNotifications = [
          { text: 'AI Analysis complete for Patient #8210. Accuracy high.', type: 'success' },
          { text: 'Procedural Alert: High risk of ledge formation on Patient #7942.', type: 'warning' },
          { text: 'Profile information updated successfully.', type: 'info' }
        ];

        mockNotifications.forEach((n) => {
          db.run('INSERT INTO notifications (userId, text, type) VALUES (?, ?, ?)', [userId, n.text, n.type]);
        });

        console.log('Seeding completed successfully!');
      });
    } else {
      console.log('Default user already seeded.');
    }
  });
});

module.exports = db;
