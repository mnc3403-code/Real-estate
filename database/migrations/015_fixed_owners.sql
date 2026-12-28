-- 015_fixed_owners.sql
-- Sets up the 3 fixed owners (Aminur, Rafi, Maria) and restricts the Owner role to them.
-- Default password for all 3 fixed owner accounts: Demo1234!

INSERT INTO users (first_name, last_name, email, password_hash, role, phone, is_verified)
VALUES
('Aminur', 'Owner', 'aminur222@gmail.com', '$argon2id$v=19$m=65536,t=3,p=4$/WD/XgKZ0UxAWPOWZibdPA$sT4gCBb4jDnTd1wukfDY361dlJvPaBYaBrJk1V0WIog', 'agent', '+8801700000101', true),
('Rafi', 'Owner', 'rafi111@gmail.com', '$argon2id$v=19$m=65536,t=3,p=4$/WD/XgKZ0UxAWPOWZibdPA$sT4gCBb4jDnTd1wukfDY361dlJvPaBYaBrJk1V0WIog', 'agent', '+8801700000102', true),
('Maria', 'Owner', 'maria123@gmail.com', '$argon2id$v=19$m=65536,t=3,p=4$/WD/XgKZ0UxAWPOWZibdPA$sT4gCBb4jDnTd1wukfDY361dlJvPaBYaBrJk1V0WIog', 'agent', '+8801700000103', true)
ON CONFLICT (LOWER(email)) DO UPDATE SET
    first_name = EXCLUDED.first_name,
    last_name = EXCLUDED.last_name,
    role = 'agent',
    is_verified = true;

-- Distribute any existing properties from old demo agents to the 3 fixed owners
WITH fixed_owners AS (
    SELECT id, LOWER(email) AS email,
           ROW_NUMBER() OVER (ORDER BY LOWER(email)) AS rn
    FROM users
    WHERE LOWER(email) IN ('aminur222@gmail.com', 'rafi111@gmail.com', 'maria123@gmail.com')
),
numbered_props AS (
    SELECT p.id, p.agent_id,
           ROW_NUMBER() OVER (ORDER BY p.created_at, p.id) AS prn
    FROM properties p
    JOIN users u ON u.id = p.agent_id
    WHERE LOWER(u.email) NOT IN ('aminur222@gmail.com', 'rafi111@gmail.com', 'maria123@gmail.com')
)
UPDATE properties p
SET agent_id = fo.id
FROM numbered_props np
JOIN fixed_owners fo ON ((np.prn - 1) % 3) + 1 = fo.rn
WHERE p.id = np.id;

-- Sync inquiries, appointments, and message_threads with updated property owners
UPDATE inquiries i
SET agent_id = p.agent_id
FROM properties p
WHERE i.property_id = p.id AND i.agent_id <> p.agent_id;

UPDATE appointments a
SET agent_id = p.agent_id
FROM properties p
WHERE a.property_id = p.id AND a.agent_id <> p.agent_id;

UPDATE message_threads mt
SET agent_id = p.agent_id
FROM properties p
WHERE mt.property_id = p.id AND mt.agent_id <> p.agent_id;

-- Ensure no other account holds the Owner (agent) role
UPDATE users
SET role = 'user'
WHERE role = 'agent'
  AND LOWER(email) NOT IN ('aminur222@gmail.com', 'rafi111@gmail.com', 'maria123@gmail.com');
