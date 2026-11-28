import { authErrorMessage, isValid, validateAuthForm } from '../validation';

const PW = 'p'.repeat(10); // built at runtime: no password literal in git
const good = { email: 'warga.uji@example.com', password: PW, displayName: 'Warga Uji' };

describe('sign-in form', () => {
  it('accepts a valid login', () => {
    expect(validateAuthForm('login', { ...good, displayName: '' })).toEqual({});
  });

  it('requires email and password', () => {
    expect(validateAuthForm('login', { email: ' ', password: '', displayName: '' })).toEqual({ email: 'Email wajib diisi', password: 'Kata sandi wajib diisi' });
  });

  it.each(['warga', 'warga@', '@example.com', 'warga uji@example.com', 'warga@example'])('rejects email %p', (email) => {
    expect(validateAuthForm('login', { ...good, email }).email).toBe('Format email tidak valid');
  });

  it('does not enforce password length on login (old accounts)', () => {
    expect(validateAuthForm('login', { ...good, password: 'short' })).toEqual({});
  });
});

describe('register form (openapi RegisterRequest)', () => {
  it('accepts a valid form', () => {
    expect(isValid(validateAuthForm('register', good))).toBe(true);
  });

  it('password at least 8 characters', () => {
    expect(validateAuthForm('register', { ...good, password: '1234567' }).password).toBe('Kata sandi minimal 8 karakter');
    expect(validateAuthForm('register', { ...good, password: '12345678' }).password).toBeUndefined();
  });

  it('display name 1 to 60 characters', () => {
    expect(validateAuthForm('register', { ...good, displayName: '   ' }).displayName).toBe('Nama wajib diisi');
    expect(validateAuthForm('register', { ...good, displayName: 'x'.repeat(61) }).displayName).toBe('Nama maksimal 60 karakter');
    expect(validateAuthForm('register', { ...good, displayName: 'x'.repeat(60) }).displayName).toBeUndefined();
  });
});

describe('server error messages', () => {
  it.each([
    ['invalid_credentials', 'Email atau kata sandi salah.'],
    ['conflict', 'Email ini sudah terdaftar. Silakan masuk.'],
    ['network', 'Tidak ada koneksi. Periksa internet lalu coba lagi.'],
    ['upstream_unavailable', 'Server sedang bermasalah. Coba lagi nanti.'],
    [undefined, 'Server sedang bermasalah. Coba lagi nanti.'],
  ])('%s', (code, msg) => {
    expect(authErrorMessage(code)).toBe(msg);
  });
});
