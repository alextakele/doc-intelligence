import { query } from '../src/config/database.js';
import { hashPassword } from '../src/utils/hash.js';

/**
 * Seed test users for development
 */
async function seedUsers() {
  console.log('🌱 Seeding test users...\n');

  const testUsers = [
    {
      email: 'applicant@niis.gov',
      password: 'SecurePass123!',
      role: 'applicant',
      full_name: 'John Applicant'
    },
    {
      email: 'lawyer@niis.gov',
      password: 'SecurePass123!',
      role: 'lawyer',
      full_name: 'Sarah Lawyer'
    },
    {
      email: 'officer@niis.gov',
      password: 'SecurePass123!',
      role: 'officer',
      full_name: 'Mike Officer'
    },
    {
      email: 'admin@niis.gov',
      password: 'SecurePass123!',
      role: 'admin',
      full_name: 'Admin User'
    }
  ];

  for (const user of testUsers) {
    try {
      // Check if user already exists
      const existingUser = await query(
        'SELECT id FROM users WHERE email = $1',
        [user.email]
      );

      if (existingUser.rows.length > 0) {
        console.log(`⏭️  User ${user.email} already exists, skipping...`);
        continue;
      }

      // Hash password
      const passwordHash = await hashPassword(user.password);

      // Insert user
      const result = await query(
        `INSERT INTO users (email, password_hash, role, full_name, is_verified, is_active)
         VALUES ($1, $2, $3, $4, true, true)
         RETURNING id, email, role, full_name`,
        [user.email, passwordHash, user.role, user.full_name]
      );

      console.log(`✅ Created user: ${result.rows[0].email} (${result.rows[0].role})`);
    } catch (error: any) {
      console.error(`❌ Error creating user ${user.email}:`, error.message);
    }
  }

  console.log('\n✅ User seeding complete!\n');
  console.log('Test credentials:');
  console.log('  Email: applicant@niis.gov | lawyer@niis.gov | officer@niis.gov | admin@niis.gov');
  console.log('  Password: SecurePass123!\n');
}

// Run seeding
seedUsers()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error('❌ Seeding failed:', error);
    process.exit(1);
  });
