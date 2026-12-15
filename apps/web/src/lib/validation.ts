export function isValidEcuadorPhone(phone: string) {
  const digits = phone.replace(/\D/g, '');
  return /^(09\d{8}|5939\d{8})$/.test(digits);
}

export function isValidIp(ip: string) {
  const parts = ip.split('.');
  return parts.length === 4 && parts.every(part => /^\d{1,3}$/.test(part) && Number(part) <= 255);
}

export function isValidEcuadorId(value: string) {
  if (!/^\d{10}$/.test(value)) return false;
  const province = Number(value.slice(0, 2));
  const third = Number(value[2]);
  if (province < 1 || province > 24 || third > 5) return false;
  const coefficients = [2, 1, 2, 1, 2, 1, 2, 1, 2];
  const sum = coefficients.reduce((total, coefficient, index) => {
    const product = Number(value[index]) * coefficient;
    return total + (product > 9 ? product - 9 : product);
  }, 0);
  return (10 - sum % 10) % 10 === Number(value[9]);
}

export function isValidEcuadorRuc(value: string) {
  if (!/^\d{13}$/.test(value)) return false;
  const province = Number(value.slice(0, 2));
  const third = Number(value[2]);
  if (province < 1 || province > 24) return false;
  if (third < 6) return value.slice(10) === '001' && isValidEcuadorId(value.slice(0, 10));
  if (third === 6) {
    const weights = [3, 2, 7, 6, 5, 4, 3, 2];
    const check = (11 - weights.reduce((sum, weight, index) => sum + Number(value[index]) * weight, 0) % 11) % 11;
    return check === Number(value[8]) && value.slice(9) === '0001';
  }
  if (third === 9) {
    const weights = [4, 3, 2, 7, 6, 5, 4, 3, 2];
    const check = (11 - weights.reduce((sum, weight, index) => sum + Number(value[index]) * weight, 0) % 11) % 11;
    return check === Number(value[9]) && value.slice(10) === '001';
  }
  return false;
}
