function clean(subject) {
  return subject.trim().replace(/\s+/g, ' ');
}

// Local heuristic (no API call): most-recent subject, oldest subject, and a
// count summary, deduplicated. Good enough to seed a menu, not meant to be smart.
function deriveTitles(commitSubjects) {
  const subjects = commitSubjects.map(clean).filter(Boolean);
  if (subjects.length === 0) return [];

  const options = [];
  const add = (title) => {
    if (title && !options.includes(title)) options.push(title);
  };

  add(subjects[0]);
  if (subjects.length > 1) {
    add(subjects[subjects.length - 1]);
    add(`${subjects.length} changes: ${subjects[0]}`);
  }

  return options.slice(0, 3);
}

module.exports = { deriveTitles };
