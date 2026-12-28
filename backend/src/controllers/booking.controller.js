import { pool } from '../config/database.js'

const VALID_PAYMENT_METHODS = new Set(['bkash', 'nagad', 'card', 'bank_transfer'])
const DEFAULT_ADVANCE_PERCENT = 10
const DEFAULT_CANCELLATION_FEE_PERCENT = 20

export async function listBookings(req, res, next) {
  try {
    const { user_id: userId, role } = req.user
    let whereClause = ''
    const params = []

    if (role === 'user') {
      whereClause = 'WHERE b.customer_id = $1'
      params.push(userId)
    } else if (role === 'agent') {
      whereClause = 'WHERE b.agent_id = $1'
      params.push(userId)
    }

    const r = await pool.query(
      `SELECT b.*,
        p.title AS property_title,
        p.city AS property_city,
        p.currency AS currency,
        c.first_name AS customer_first_name,
        c.last_name AS customer_last_name,
        c.email AS customer_email,
        c.phone AS customer_phone,
        a.first_name AS agent_first_name,
        a.last_name AS agent_last_name,
        a.email AS agent_email
       FROM property_bookings b
       JOIN properties p ON p.id = b.property_id
       JOIN users c ON c.id = b.customer_id
       JOIN users a ON a.id = b.agent_id
       ${whereClause}
       ORDER BY b.booked_at DESC`,
      params,
    )

    res.json({ success: true, bookings: r.rows })
  } catch (e) {
    next(e)
  }
}

export async function createBooking(req, res, next) {
  const client = await pool.connect()
  try {
    const { propertyId, paymentMethod, paymentReference, advancePercent, notes } = req.body || {}
    const method = String(paymentMethod ?? '').trim().toLowerCase()
    const reference = String(paymentReference ?? '').trim()

    if (!propertyId) {
      return res.status(400).json({ success: false, message: 'Property is required.' })
    }
    if (!VALID_PAYMENT_METHODS.has(method)) {
      return res.status(400).json({ success: false, message: 'Choose a valid payment method (bKash, Nagad, Card, or Bank Transfer).' })
    }
    if (reference.length < 4) {
      return res.status(400).json({ success: false, message: 'Enter a valid Transaction ID / payment reference (at least 4 characters).' })
    }

    const pct = advancePercent !== undefined && advancePercent !== ''
      ? Number(advancePercent)
      : DEFAULT_ADVANCE_PERCENT
    if (!Number.isFinite(pct) || pct < 5 || pct > 100) {
      return res.status(400).json({ success: false, message: 'Advance percentage must be between 5% and 100%.' })
    }

    await client.query('BEGIN')
    const propRes = await client.query(
      `SELECT id, agent_id, title, price, status FROM properties WHERE id = $1 LIMIT 1`,
      [propertyId],
    )
    const property = propRes.rows[0]
    if (!property || property.status !== 'published') {
      await client.query('ROLLBACK')
      return res.status(404).json({ success: false, message: 'Published property not found.' })
    }

    const propertyPrice = Number(property.price)
    const advanceAmount = Math.round(propertyPrice * (pct / 100) * 100) / 100

    const bookingRes = await client.query(
      `INSERT INTO property_bookings (
        property_id, customer_id, agent_id, property_price,
        advance_percent, advance_amount, cancellation_fee_percent,
        payment_method, payment_reference, status, notes
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'confirmed', $10)
      RETURNING *`,
      [
        property.id,
        req.user.user_id,
        property.agent_id,
        propertyPrice,
        pct,
        advanceAmount,
        DEFAULT_CANCELLATION_FEE_PERCENT,
        method,
        reference,
        notes ? String(notes).trim() : null,
      ],
    )
    const booking = bookingRes.rows[0]

    await client.query(
      `INSERT INTO notifications (user_id, type, title, message)
       VALUES ($1, 'property', $2, $3)`,
      [
        property.agent_id,
        'New booking & advance payment',
        `A customer booked "${property.title}" with an advance payment of ${advanceAmount} (${method.toUpperCase()} · ${reference}).`,
      ],
    )

    await client.query(
      `INSERT INTO audit_log (actor_id, action, entity_type, entity_id, metadata)
       VALUES ($1, 'booking_created', 'property_booking', $2, $3::jsonb)`,
      [
        req.user.user_id,
        booking.id,
        JSON.stringify({ propertyId: property.id, advanceAmount, paymentMethod: method, paymentReference: reference }),
      ],
    )

    await client.query('COMMIT')
    return res.status(201).json({ success: true, booking })
  } catch (e) {
    await client.query('ROLLBACK').catch(() => {})
    next(e)
  } finally {
    client.release()
  }
}

export async function cancelBooking(req, res, next) {
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    const existingRes = await client.query(
      `SELECT b.*, p.title AS property_title
       FROM property_bookings b
       JOIN properties p ON p.id = b.property_id
       WHERE b.id = $1
       FOR UPDATE`,
      [req.params.id],
    )
    const booking = existingRes.rows[0]
    if (!booking) {
      await client.query('ROLLBACK')
      return res.status(404).json({ success: false, message: 'Booking not found.' })
    }

    const { user_id: userId, role } = req.user
    if (role !== 'admin' && booking.customer_id !== userId && booking.agent_id !== userId) {
      await client.query('ROLLBACK')
      return res.status(403).json({ success: false, message: 'You do not have permission to cancel this booking.' })
    }

    if (booking.status === 'cancelled') {
      await client.query('ROLLBACK')
      return res.status(400).json({ success: false, message: 'This booking is already cancelled.' })
    }

    const advance = Number(booking.advance_amount)
    const feePct = Number(booking.cancellation_fee_percent)
    const cancellationFee = Math.round(advance * (feePct / 100) * 100) / 100
    const refundAmount = Math.max(0, Math.round((advance - cancellationFee) * 100) / 100)

    const updatedRes = await client.query(
      `UPDATE property_bookings
       SET status = 'cancelled',
           cancellation_fee = $1,
           refund_amount = $2,
           cancelled_at = NOW()
       WHERE id = $3
       RETURNING *`,
      [cancellationFee, refundAmount, booking.id],
    )
    const updated = updatedRes.rows[0]

    await client.query(
      `INSERT INTO notifications (user_id, type, title, message)
       VALUES ($1, 'property', $2, $3)`,
      [
        booking.agent_id,
        'Booking cancelled',
        `Booking for "${booking.property_title}" was cancelled. Cancellation fee deducted: ${cancellationFee}, Refund: ${refundAmount}.`,
      ],
    )

    await client.query(
      `INSERT INTO audit_log (actor_id, action, entity_type, entity_id, metadata)
       VALUES ($1, 'booking_cancelled', 'property_booking', $2, $3::jsonb)`,
      [
        userId,
        booking.id,
        JSON.stringify({ advanceAmount: advance, cancellationFee, refundAmount, feePct }),
      ],
    )

    await client.query('COMMIT')
    return res.json({
      success: true,
      message: `Booking cancelled. ${feePct}% cancellation fee (${cancellationFee}) deducted; ${refundAmount} will be refunded.`,
      booking: updated,
    })
  } catch (e) {
    await client.query('ROLLBACK').catch(() => {})
    next(e)
  } finally {
    client.release()
  }
}
