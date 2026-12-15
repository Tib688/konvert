// Compare deux numéros de version : « 1.10.0 » est plus récent que « 1.9.2 »
const parts = (v) => String(v || '').replace(/^v/, '').split('-')[0].split('.').map((n) => parseInt(n, 10) || 0);
function isNewer(candidate, current) {
  const a = parts(candidate), b = parts(current);
  for (let i = 0; i < 3; i++) if ((a[i] || 0) !== (b[i] || 0)) return (a[i] || 0) > (b[i] || 0);
  return false;
}
module.exports = { isNewer };
