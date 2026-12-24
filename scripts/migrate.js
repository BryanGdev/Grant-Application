#!/usr/bin/env node

/**
 * Database Migration Script
 * Runs all migrations in db/migrations/ folder
 * 
 * Usage:
 *   npm run migrate        # Run all migrations
 *   npm run migrate:reset  # Reset database
 */

import { Client } from "pg";
import fs from "fs";
import path from "path";

const connectionString =
  process.env.DATABASE_URL ||
  "postgresql://postgres:postgres@localhost:5432/grant_platform";

const migrationsDir = path.join(process.cwd(), "db", "migrations");

async function runMigrations() {
  const client = new Client({ connectionString });

  try {
    await client.connect();
    console.log("✓ Connected to database");

    // Create migrations table if it doesn't exist
    await client.query(`
      CREATE TABLE IF NOT EXISTS migrations (
        id SERIAL PRIMARY KEY,
        name VARCHAR(255) NOT NULL UNIQUE,
        executed_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `);

    // Get all migration files
    const migrationFiles = fs
      .readdirSync(migrationsDir)
      .filter((f) => f.endsWith(".sql"))
      .sort();

    console.log(`Found ${migrationFiles.length} migration(s)`);

    for (const file of migrationFiles) {
      // Check if migration already ran
      const result = await client.query(
        "SELECT id FROM migrations WHERE name = $1",
        [file]
      );

      if (result.rows.length > 0) {
        console.log(`⊘ Skipped: ${file} (already executed)`);
        continue;
      }

      // Read and execute migration
      const filePath = path.join(migrationsDir, file);
      const sql = fs.readFileSync(filePath, "utf-8");

      console.log(`→ Running: ${file}`);

      await client.query(sql);

      // Record migration
      await client.query("INSERT INTO migrations (name) VALUES ($1)", [file]);

      console.log(`✓ Completed: ${file}`);
    }

    console.log("\n✓ All migrations completed successfully!");
  } catch (error) {
    console.error("✗ Migration error:", error);
    process.exit(1);
  } finally {
    await client.end();
  }
}

// Run migrations
runMigrations();
