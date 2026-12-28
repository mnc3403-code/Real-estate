-- 018_create_bookings.sql
-- Stores property/plot bookings with advance payment and cancellation fee deduction.

CREATE TABLE IF NOT EXISTS property_bookings (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    property_id UUID NOT NULL REFERENCES properties(id) ON DELETE CASCADE,
    customer_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    agent_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    property_price NUMERIC(14,2) NOT NULL CHECK (property_price >= 0),
    advance_percent NUMERIC(5,2) NOT NULL DEFAULT 10.00 CHECK (advance_percent > 0 AND advance_percent <= 100),
    advance_amount NUMERIC(14,2) NOT NULL CHECK (advance_amount > 0),
    cancellation_fee_percent NUMERIC(5,2) NOT NULL DEFAULT 20.00 CHECK (cancellation_fee_percent >= 0 AND cancellation_fee_percent <= 100),
    cancellation_fee NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK (cancellation_fee >= 0),
    refund_amount NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK (refund_amount >= 0),
    payment_method VARCHAR(40) NOT NULL,
    payment_reference VARCHAR(120) NOT NULL,
    status VARCHAR(30) NOT NULL DEFAULT 'confirmed' CHECK (status IN ('confirmed', 'cancelled', 'completed')),
    notes TEXT,
    booked_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    cancelled_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS property_bookings_customer_idx ON property_bookings(customer_id, booked_at DESC);
CREATE INDEX IF NOT EXISTS property_bookings_agent_idx ON property_bookings(agent_id, booked_at DESC);
CREATE INDEX IF NOT EXISTS property_bookings_property_idx ON property_bookings(property_id, booked_at DESC);
