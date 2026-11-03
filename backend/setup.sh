#!/bin/bash

# NIIS Backend Setup Script
# This script sets up the backend environment and database

set -e  # Exit on error

echo "╔═══════════════════════════════════════════════════════════╗"
echo "║         NIIS Backend Setup Script                         ║"
echo "╚═══════════════════════════════════════════════════════════╝"
echo ""

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

# Check if Node.js is installed
if ! command -v node &> /dev/null; then
    echo -e "${RED}❌ Node.js is not installed${NC}"
    echo "Please install Node.js 20.x or higher"
    exit 1
fi

echo -e "${GREEN}✅ Node.js $(node --version) found${NC}"

# Check if PostgreSQL is installed
if ! command -v psql &> /dev/null; then
    echo -e "${RED}❌ PostgreSQL is not installed${NC}"
    echo "Please install PostgreSQL 16.x or higher"
    exit 1
fi

echo -e "${GREEN}✅ PostgreSQL found${NC}"

# Install dependencies
echo ""
echo "📦 Installing dependencies..."
npm install

# Create .env file if it doesn't exist
if [ ! -f .env ]; then
    echo ""
    echo "📝 Creating .env file..."
    cp .env.example .env
    echo -e "${YELLOW}⚠️  Please edit .env file with your configuration${NC}"
fi

# Create logs directory
mkdir -p logs
echo -e "${GREEN}✅ Logs directory created${NC}"

# Database setup
echo ""
echo "🗄️  Setting up database..."
read -p "Do you want to setup the database now? (y/n) " -n 1 -r
echo
if [[ $REPLY =~ ^[Yy]$ ]]; then
    read -p "Enter database name (default: niis_db): " DB_NAME
    DB_NAME=${DB_NAME:-niis_db}
    
    read -p "Enter database user (default: niis_user): " DB_USER
    DB_USER=${DB_USER:-niis_user}
    
    read -sp "Enter database password: " DB_PASSWORD
    echo
    
    # Create database
    echo "Creating database..."
    psql postgres -c "CREATE DATABASE $DB_NAME;" 2>/dev/null || echo "Database may already exist"
    
    # Create user
    echo "Creating user..."
    psql postgres -c "CREATE USER $DB_USER WITH ENCRYPTED PASSWORD '$DB_PASSWORD';" 2>/dev/null || echo "User may already exist"
    
    # Grant privileges
    echo "Granting privileges..."
    psql postgres -c "GRANT ALL PRIVILEGES ON DATABASE $DB_NAME TO $DB_USER;"
    
    # Run schema
    echo "Running database schema..."
    psql -U $DB_USER -d $DB_NAME -f ../database/schema.sql
    
    echo -e "${GREEN}✅ Database setup complete${NC}"
    
    # Update .env file
    echo ""
    echo "Updating .env file with database credentials..."
    sed -i.bak "s/DB_NAME=.*/DB_NAME=$DB_NAME/" .env
    sed -i.bak "s/DB_USER=.*/DB_USER=$DB_USER/" .env
    sed -i.bak "s/DB_PASSWORD=.*/DB_PASSWORD=$DB_PASSWORD/" .env
    rm .env.bak
fi

echo ""
echo "╔═══════════════════════════════════════════════════════════╗"
echo "║         Setup Complete!                                    ║"
echo "╚═══════════════════════════════════════════════════════════╝"
echo ""
echo "Next steps:"
echo "1. Edit .env file with your configuration"
echo "2. Run 'npm run dev' to start the development server"
echo "3. Test the API at http://localhost:3000/health"
echo ""
echo "Documentation:"
echo "- README.md - Quick start guide"
echo "- ../BACKEND_IMPLEMENTATION_GUIDE.md - Full implementation guide"
echo ""
