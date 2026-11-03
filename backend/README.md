# NIIS Backend API

Production-grade backend for the National Integrated Immigration System (NIIS).

## 🚀 Quick Start

### Prerequisites

- Node.js 20.x or higher
- PostgreSQL 16.x
- npm 10.x or higher

### Installation

```bash
# 1. Install dependencies
npm install

# 2. Setup environment variables
cp .env.example .env
# Edit .env with your configuration

# 3. Setup PostgreSQL database
createdb niis_db
psql -d niis_db -f ../database/schema.sql

# 4. Start development server
npm run dev
```

The server will start on `http://localhost:3000`

## Project Structure

```
backend/
├── src/
│   ├── config/              # Configuration files
│   │   └── database.ts      # Database connection
│   ├── controllers/         # Request handlers
│   │   ├── auth.controller.ts
│   │   └── case.controller.ts
│   ├── middleware/          # Express middleware
│   │   ├── auth.middleware.ts
│   │   ├── error.middleware.ts
│   │   └── rateLimit.middleware.ts
│   ├── models/              # Database models
│   │   ├── user.model.ts
│   │   └── case.model.ts
│   ├── routes/              # API routes
│   │   ├── auth.routes.ts
│   │   └── case.routes.ts
│   ├── services/            # Business logic
│   │   └── auth.service.ts
│   ├── types/               # TypeScript types
│   │   └── index.ts
│   ├── utils/               # Helper functions
│   │   ├── hash.ts
│   │   ├── jwt.ts
│   │   ├── logger.ts
│   │   └── validation.ts
│   └── server.ts            # Entry point
├── logs/                    # Application logs
├── .env.example             # Environment template
├── package.json
├── tsconfig.json
└── README.md
```

## Environment Variables

Create a `.env` file with the following variables:

```env
# Server
NODE_ENV=development
PORT=3000
API_VERSION=v1
CORS_ORIGIN=http://localhost:5173

# Database
DATABASE_URL=postgresql://niis_user:niis_password@localhost:5432/niis_db
DB_HOST=localhost
DB_PORT=5432
DB_NAME=niis_db
DB_USER=niis_user
DB_PASSWORD=niis_password

# JWT
JWT_SECRET=your-secret-key-here
JWT_EXPIRES_IN=15m
JWT_REFRESH_SECRET=your-refresh-secret-key-here
JWT_REFRESH_EXPIRES_IN=7d

# Security
BCRYPT_ROUNDS=12
RATE_LIMIT_WINDOW_MS=900000
RATE_LIMIT_MAX_REQUESTS=100

# Logging
LOG_LEVEL=info
```

## 📡 API Endpoints

### Authentication

```
POST   /api/v1/auth/register     - Register new user
POST   /api/v1/auth/login        - Login user
POST   /api/v1/auth/logout       - Logout user
POST   /api/v1/auth/refresh      - Refresh access token
GET    /api/v1/auth/me           - Get current user
```

### Cases

```
GET    /api/v1/cases             - List cases (filtered by role)
POST   /api/v1/cases             - Create new case
GET    /api/v1/cases/statistics  - Get case statistics
GET    /api/v1/cases/:id         - Get case details
PUT    /api/v1/cases/:id         - Update case
DELETE /api/v1/cases/:id         - Delete case
GET    /api/v1/cases/:id/history - Get case history
```

## Testing

### Register a User

```bash
curl -X POST http://localhost:3000/api/v1/auth/register \
  -H "Content-Type: application/json" \
  -d '{
    "email": "applicant@example.com",
    "password": "SecurePass123!",
    "role": "applicant",
    "first_name": "John",
    "last_name": "Doe"
  }'
```

### Login

```bash
curl -X POST http://localhost:3000/api/v1/auth/login \
  -H "Content-Type: application/json" \
  -d '{
    "email": "applicant@example.com",
    "password": "SecurePass123!"
  }'
```

### Create a Case (with token)

```bash
curl -X POST http://localhost:3000/api/v1/cases \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -d '{
    "case_type": "asylum",
    "country_of_origin": "Ethiopia",
    "notes": "Seeking asylum due to persecution"
  }'
```

### Get Cases

```bash
curl -X GET http://localhost:3000/api/v1/cases \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN"
```

## Security Features

- **Password Hashing**: bcrypt with 12 rounds
- **JWT Authentication**: Access + Refresh tokens
- **Rate Limiting**: Prevents brute force attacks
- **CORS**: Configured for frontend origin
- **Helmet**: Security headers
- **Input Validation**: Zod schema validation
- **SQL Injection Prevention**: Parameterized queries
- **Row-Level Security**: PostgreSQL RLS policies

##  Database Schema

The backend uses a comprehensive PostgreSQL schema with:

- **Users & Profiles**: Authentication and user data
- **Cases**: Immigration case management
- **Documents**: File metadata and verification
- **RAG System**: Knowledge base for AI
- **AI Logs**: Query and response tracking
- **Audit Trails**: Complete action history

See `../database/schema.sql` for full schema.

## 🛠️ Development

### Available Scripts

```bash
npm run dev      # Start development server with hot reload
npm run build    # Build for production
npm start        # Start production server
npm test         # Run tests
npm run lint     # Lint code
npm run format   # Format code
```

### Adding New Endpoints

1. Create model in `src/models/`
2. Create service in `src/services/`
3. Create controller in `src/controllers/`
4. Create routes in `src/routes/`
5. Import routes in `src/server.ts`

## 🐛 Troubleshooting

### Database Connection Failed

```bash
# Check PostgreSQL is running
pg_isready

# Verify credentials
psql -U niis_user -d niis_db

# Check .env file
cat .env | grep DB_
```

### Port Already in Use

```bash
# Find process using port 3000
lsof -ti:3000

# Kill process
kill -9 $(lsof -ti:3000)
```

### Module Not Found

```bash
# Clean install
rm -rf node_modules package-lock.json
npm install
```

## 📝 Logging

Logs are stored in the `logs/` directory:

- `error.log` - Error level logs
- `combined.log` - All logs

View logs in real-time:

```bash
tail -f logs/combined.log
```

## 🚀 Deployment

### Docker

```bash
# Build image
docker build -t niis-backend .

# Run container
docker run -p 3000:3000 --env-file .env niis-backend
```

### Production Checklist

- [ ] Set `NODE_ENV=production`
- [ ] Use strong JWT secrets
- [ ] Enable HTTPS
- [ ] Configure proper CORS origins
- [ ] Setup database backups
- [ ] Configure logging
- [ ] Setup monitoring
- [ ] Enable rate limiting
- [ ] Review security headers

## Documentation

- [Backend Implementation Guide](../BACKEND_IMPLEMENTATION_GUIDE.md)
- [Full Stack Summary](../FULL_STACK_SUMMARY.md)
- [Tech Stack](../TECH_STACK.md)
- [Database Schema](../database/schema.sql)

## Implementation Status

### Completed
- [x] Project structure
- [x] Database connection
- [x] Authentication system
- [x] User management
- [x] Case management
- [x] JWT middleware
- [x] Rate limiting
- [x] Error handling
- [x] Logging
- [x] Input validation

### In Progress
- [ ] Document upload
- [ ] AI integration
- [ ] RAG pipeline
- [ ] Email notifications
- [ ] Background jobs

### Planned
- [ ] OCR processing
- [ ] Risk prediction
- [ ] Admin dashboard
- [ ] Testing suite
- [ ] API documentation

## Contributing

1. Create a feature branch
2. Make your changes
3. Write tests
4. Submit a pull request

## License

MIT License - See LICENSE file for details

---

**Version**: 1.0.0  
**Status**: Core Features Complete  
**Last Updated**: February 13, 2026
