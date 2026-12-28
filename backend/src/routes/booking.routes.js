import { Router } from 'express'
import { listBookings, createBooking, cancelBooking } from '../controllers/booking.controller.js'
import { requireAuth } from '../middleware/auth.middleware.js'
import { requireRole } from '../middleware/role.middleware.js'

const r = Router()
r.get('/', requireAuth, listBookings)
r.post('/', requireAuth, requireRole('user'), createBooking)
r.post('/:id/cancel', requireAuth, cancelBooking)

export default r
