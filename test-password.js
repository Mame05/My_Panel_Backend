// test-password-with-pepper.js
const bcrypt = require('bcrypt');

const hash = '$2y$13$MNrhu3E5juJIFKd8vFwLme/wJYiO5H530LQHSjn4IPtWaIcepYzm.';
const passwordToTest = 'M@mitach02';
const pepper = 'VOTRE_PEPPER_ICI'; // ⚠️ Remplacer par la valeur de SECURITY_PEPPER

// Convertir $2y$ en $2b$
const hashConverted = hash.replace('$2y$', '$2b$');

// Tester SANS pepper
bcrypt.compare(passwordToTest, hashConverted).then(result => {
  console.log('Sans pepper:', result ? '✅ MATCH' : '❌ NO MATCH');
});

// Tester AVEC pepper
bcrypt.compare(passwordToTest + pepper, hashConverted).then(result => {
  console.log('Avec pepper:', result ? '✅ MATCH' : '❌ NO MATCH');
});