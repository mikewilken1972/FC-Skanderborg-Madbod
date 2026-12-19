const rows = [
  // Old format
  ["", "Voksen", "1", "Mikkel", "1990", "12345678", "mikkel@test", "30", "test comment"],
  // Compact format
  ["Kaffe", "1", "Simon"],
  // Skip number format
  ["Grill", "Lars"],
  // Just task name
  ["Oprydning"]
];

for (const row of rows) {
  const col0 = row[0]?.trim() || '';
  const col1 = row[1]?.trim() || '';
  let typeCol = -1;
  if (col0) typeCol = 0;
  else if (col1) typeCol = 1;

  if (typeCol !== -1) {
    const type = row[typeCol]?.trim() || '';
    let num = row[typeCol + 1]?.trim() || '';
    let name = row[typeCol + 2]?.trim() || '';
    let aargang = row[typeCol + 3]?.trim() || '';
    let mobile = row[typeCol + 4]?.trim() || '';
    let email = row[typeCol + 5]?.trim() || '';
    let alder = row[typeCol + 6]?.trim() || '';
    let comment = row[typeCol + 7]?.trim() || '';

    if (num && isNaN(parseInt(num, 10))) {
      comment = alder;
      alder = email;
      email = mobile;
      mobile = aargang;
      aargang = name;
      name = num;
      num = '';
    }

    const title = num ? `${type} ${num}` : type;
    const assignedTo = name || null;
    console.log({ title, assignedTo, assignees: assignedTo ? assignedTo.split(',').map(n => n.trim()).filter(Boolean) : [] });
  }
}
