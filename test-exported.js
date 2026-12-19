const rows = [
  ["Dato", "Vagt Navn", "Vagt Start", "Vagt Slut", "Opgave Start", "Opgave Slut", "Opgave", "Beskrivelse", "Tildelt til", "Status"],
  ["2026-08-01", "Formiddag", "07.00", "11.45", "07.00", "11.45", "Voksen 1", "Info: ...", "Mikkel", "taget"],
  ["2026-08-01", "Formiddag", "07.00", "11.45", "", "", "Ung 1", "Info: ...", "", "ledig"],
  ["2026-08-01", "Eftermiddag", "12.00", "16.45", "", "", "Voksen 1", "", "Simon", "taget"]
];

const shifts = new Map(); // key: "shiftName-startTime-endTime" -> id
let idCounter = 1;

for (let i = 1; i < rows.length; i++) {
  const row = rows[i];
  if (!row || row.length === 0) continue;
  
  const shiftName = row[1]?.trim();
  if (!shiftName) continue;
  
  const shiftStart = row[2]?.trim() || '';
  const shiftEnd = row[3]?.trim() || '';
  
  const shiftKey = `${shiftName}-${shiftStart}-${shiftEnd}`;
  let shiftId = shifts.get(shiftKey);
  
  if (!shiftId) {
    shiftId = `shift_${idCounter++}`;
    shifts.set(shiftKey, shiftId);
    console.log(`Create shift: ${shiftName} ${shiftStart}-${shiftEnd} -> ${shiftId}`);
  }
  
  const taskTitle = row[6]?.trim();
  if (taskTitle) {
    const taskStart = row[4]?.trim() || '';
    const taskEnd = row[5]?.trim() || '';
    const description = row[7]?.trim() || '';
    const assignedTo = row[8]?.trim() || null;
    const assigneesList = assignedTo ? assignedTo.split(',').map(n => n.trim()).filter(Boolean) : [];
    const status = row[9]?.trim() === 'taget' || row[9]?.trim() === 'udført' ? row[9].trim() : (assigneesList.length > 0 ? 'taget' : 'ledig');
    
    console.log(`Create task for ${shiftId}: ${taskTitle} (assigned to ${assigneesList.join(',')})`);
  }
}
