-- 016_add_parking_amenities.sql
-- Adds parking count and amenities list to properties so owners can manage all modal details in PostgreSQL.

ALTER TABLE properties
    ADD COLUMN IF NOT EXISTS parking SMALLINT DEFAULT 1 CHECK (parking IS NULL OR parking >= 0),
    ADD COLUMN IF NOT EXISTS amenities TEXT[] NOT NULL DEFAULT ARRAY[
        '24/7 Armed Security & CCTV',
        '100% Power Generator Backup',
        'Dedicated Parking Spot'
    ];
