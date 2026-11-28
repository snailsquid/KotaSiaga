// Sign-in and register form checks, matching root openapi.yaml RegisterRequest / LoginRequest
// (email format, password min 8, display_name 1 to 60). The server checks again; these only
// save a round trip and give a clear message.

export type AuthMode = 'login' | 'register';

export interface AuthForm {
  email: string;
  password: string;
  displayName: string;
}

export type AuthFormErrors = Partial<Record<keyof AuthForm, string>>;

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

export function validateAuthForm(mode: AuthMode, f: AuthForm): AuthFormErrors {
  const e: AuthFormErrors = {};
  const email = f.email.trim();
  if (!email) e.email = 'Email wajib diisi';
  else if (!EMAIL.test(email) || email.length > 254) e.email = 'Format email tidak valid';
  if (!f.password) e.password = 'Kata sandi wajib diisi';
  else if (mode === 'register' && f.password.length < 8) e.password = 'Kata sandi minimal 8 karakter';
  if (mode === 'register') {
    const name = f.displayName.trim();
    if (!name) e.displayName = 'Nama wajib diisi';
    else if (name.length > 60) e.displayName = 'Nama maksimal 60 karakter';
  }
  return e;
}

export const isValid = (e: AuthFormErrors) => Object.keys(e).length === 0;

/** Message for a failed login/register call (ApiError code), shown under the form. */
export function authErrorMessage(code: string | undefined): string {
  switch (code) {
    case 'invalid_credentials':
      return 'Email atau kata sandi salah.';
    case 'conflict':
      return 'Email ini sudah terdaftar. Silakan masuk.';
    case 'validation_error':
      return 'Data belum lengkap atau tidak valid.';
    case 'rate_limited':
      return 'Terlalu banyak percobaan. Coba lagi sebentar lagi.';
    case 'network':
    case 'timeout':
      return 'Tidak ada koneksi. Periksa internet lalu coba lagi.';
    default:
      return 'Server sedang bermasalah. Coba lagi nanti.';
  }
}
