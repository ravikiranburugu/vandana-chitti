export function normalizePhone(value: string) {
  let phone = value.trim().replace(/[\s()-]/g, "");
  if (/^[6-9]\d{9}$/.test(phone)) phone = `+91${phone}`;
  if (!/^\+[1-9]\d{7,14}$/.test(phone))
    throw new Error(
      "Enter a valid phone number with country code (for example +91), or a 10-digit Indian mobile number.",
    );
  return phone;
}
export function checkPassword(password: string) {
  if (password.length < 12 || password.length > 128)
    throw new Error("Use a password between 12 and 128 characters.");
}
