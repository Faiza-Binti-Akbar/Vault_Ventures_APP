async function listActiveReferenceEntries(connection, listCode) {
  const [rows] = await connection.execute(
    `SELECT value_code AS code, label
       FROM reference_list_entries
      WHERE list_code = ? AND is_active = 1
      ORDER BY sort_order, id`,
    [listCode],
  );
  return rows.map(({ code, label }) => ({ code, label, isActive: true }));
}

async function findActiveReferenceEntryId(connection, listCode, valueCode) {
  const [[row]] = await connection.execute(
    'SELECT id FROM reference_list_entries WHERE list_code = ? AND value_code = ? AND is_active = 1',
    [listCode, valueCode],
  );
  return row?.id ?? null;
}

module.exports = { listActiveReferenceEntries, findActiveReferenceEntryId };
