import { getDownloadURL, ref, uploadBytesResumable } from 'firebase/storage';
import { storage } from '../firebase';

export const MAX_COVER_BYTES = 5 * 1024 * 1024;
export const ALLOWED_COVER_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];

// If no bytes move for this long, the upload is cancelled with a clear error
// (instead of Firebase silently retrying for up to 10 minutes).
const STALL_TIMEOUT_MS = 15000;

export function validateCover(file) {
  if (!ALLOWED_COVER_TYPES.includes(file.type)) return 'Cover must be a JPG, PNG, WebP or GIF image.';
  if (file.size > MAX_COVER_BYTES) return 'Cover image must be smaller than 5 MB.';
  return null;
}

function friendlyUploadError(err) {
  switch (err && err.code) {
    case 'storage/unauthorized':
      return 'Upload not allowed. You must be an admin, and the Storage rules must be deployed.';
    case 'storage/bucket-not-found':
    case 'storage/project-not-found':
      return 'Firebase Storage is not set up for this project yet. Paste an image URL instead.';
    case 'storage/quota-exceeded':
      return 'Firebase Storage quota exceeded.';
    default:
      return (err && err.message) || 'Image upload failed.';
  }
}

// Uploads to Firebase Cloud Storage (allowed for admins only by storage.rules).
// Fails fast with a readable message if the upload stalls (e.g. Storage not set up).
export function uploadCover(file) {
  return new Promise((resolve, reject) => {
    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
    const coverPath = `book-covers/${Date.now()}-${safeName}`;
    const fileRef = ref(storage, coverPath);
    const task = uploadBytesResumable(fileRef, file, { contentType: file.type });

    let timer;
    const armTimer = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        task.cancel();
        reject(
          new Error(
            'Image upload is not progressing. Firebase Storage may not be set up, or your connection is too slow. ' +
              'Paste an image URL instead, or try again.'
          )
        );
      }, STALL_TIMEOUT_MS);
    };

    armTimer();
    task.on(
      'state_changed',
      armTimer, // progress made: reset the stall timer
      (err) => {
        clearTimeout(timer);
        reject(new Error(friendlyUploadError(err)));
      },
      async () => {
        clearTimeout(timer);
        try {
          resolve({ coverPath, coverUrl: await getDownloadURL(fileRef) });
        } catch (err) {
          reject(new Error(friendlyUploadError(err)));
        }
      }
    );
  });
}
