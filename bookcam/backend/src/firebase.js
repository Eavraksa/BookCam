const admin = require('firebase-admin');

const {
  FIREBASE_PROJECT_ID,
  FIREBASE_CLIENT_EMAIL,
  FIREBASE_PRIVATE_KEY,
  FIREBASE_SERVICE_ACCOUNT_BASE64,
  FIREBASE_STORAGE_BUCKET,
} = process.env;

/**
 * Builds the service-account credentials from environment variables.
 *
 * Option A (most reliable on hosting platforms): FIREBASE_SERVICE_ACCOUNT_BASE64
 *   = the whole service-account JSON file, base64-encoded (one line, no quoting problems).
 * Option B: FIREBASE_PROJECT_ID + FIREBASE_CLIENT_EMAIL + FIREBASE_PRIVATE_KEY.
 *   Wrapping quotes and literal "\n" sequences are cleaned up automatically.
 */
function loadServiceAccount() {
  if (FIREBASE_SERVICE_ACCOUNT_BASE64) {
    let json;
    try {
      json = JSON.parse(Buffer.from(FIREBASE_SERVICE_ACCOUNT_BASE64.trim(), 'base64').toString('utf8'));
    } catch (err) {
      throw new Error('FIREBASE_SERVICE_ACCOUNT_BASE64 is not valid base64 of a service-account JSON file.');
    }
    return { projectId: json.project_id, clientEmail: json.client_email, privateKey: json.private_key };
  }

  if (!FIREBASE_PROJECT_ID || !FIREBASE_CLIENT_EMAIL || !FIREBASE_PRIVATE_KEY) {
    throw new Error(
      'Missing Firebase Admin credentials. Set FIREBASE_SERVICE_ACCOUNT_BASE64, or set ' +
        'FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL and FIREBASE_PRIVATE_KEY (see backend/.env.example).'
    );
  }

  let key = FIREBASE_PRIVATE_KEY.trim();
  // Remove quotes that get pasted along with the value
  if ((key.startsWith('"') && key.endsWith('"')) || (key.startsWith("'") && key.endsWith("'"))) {
    key = key.slice(1, -1);
  }
  // .env / dashboard values store newlines as the two characters "\n"
  key = key.replace(/\\n/g, '\n').trim() + '\n';

  if (!key.includes('-----BEGIN PRIVATE KEY-----') || !key.includes('-----END PRIVATE KEY-----')) {
    throw new Error(
      'FIREBASE_PRIVATE_KEY is not a valid key: it must start with "-----BEGIN PRIVATE KEY-----" and end with ' +
        '"-----END PRIVATE KEY-----". Re-copy the "private_key" value from the JSON file, or use FIREBASE_SERVICE_ACCOUNT_BASE64.'
    );
  }

  return { projectId: FIREBASE_PROJECT_ID, clientEmail: FIREBASE_CLIENT_EMAIL.trim(), privateKey: key };
}

if (!admin.apps.length) {
  admin.initializeApp({
    credential: admin.credential.cert(loadServiceAccount()),
    storageBucket: FIREBASE_STORAGE_BUCKET || undefined,
  });
}

const db = admin.firestore();
const auth = admin.auth();
const bucket = FIREBASE_STORAGE_BUCKET ? admin.storage().bucket() : null;

module.exports = { admin, db, auth, bucket };