export function formatBdt(value?: string | null, fixedPrecision = false) {
  const amount = value?.trim();
  if (!amount || !/^\d+(?:\.\d{1,2})?$/.test(amount)) return 'Not set';
  const [whole, fraction] = amount.split('.');
  const prefix = whole.slice(0, -3);
  const grouped = prefix
    ? `${prefix.replace(/\B(?=(\d{2})+(?!\d))/g, ',')},${whole.slice(-3)}`
    : whole;
  const decimals = fixedPrecision ? (fraction ?? '').padEnd(2, '0') : fraction?.replace(/0+$/, '');
  return `BDT ${grouped}${decimals ? `.${decimals}` : ''}`;
}
