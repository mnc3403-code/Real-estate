import 'dotenv/config'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import express from 'express'
import cors from 'cors'
import helmet from 'helmet'
import { checkDatabaseConnection } from './config/database.js'
import authRoutes from './routes/auth.routes.js'
import propertyRoutes from './routes/property.routes.js'
import dashboardRoutes from './routes/dashboard.routes.js'
import savedRoutes from './routes/saved.routes.js'
import inquiryRoutes from './routes/inquiry.routes.js'
import appointmentRoutes from './routes/appointment.routes.js'
import adminRoutes from './routes/admin.routes.js'
import notificationRoutes from './routes/notification.routes.js'
import imageRoutes from './routes/image.routes.js'
import bookingRoutes from './routes/booking.routes.js'
import { errorHandler, notFound } from './middleware/error.middleware.js'

const app = express()
const port = Number(process.env.PORT) || 5000
const __dirname = path.dirname(fileURLToPath(import.meta.url))
const uploadsDir = path.resolve(__dirname, '../uploads')

const allowedOrigins = new Set([
  process.env.FRONTEND_ORIGIN || 'http://localhost:5173',
  'http://localhost:5173',
  'http://127.0.0.1:5173',
])

app.use(helmet({ crossOriginResourcePolicy: false }))
app.use(cors({
  origin(origin, callback) {
    if (!origin || allowedOrigins.has(origin) || (process.env.NODE_ENV !== 'production' && /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin))) {
      return callback(null, true)
    }
    return callback(new Error('Not allowed by CORS'))
  },
  credentials: true,
}))
app.use(express.json({ limit: '10mb' }))
app.use('/uploads', express.static(uploadsDir))

app.get('/api/health', async (req, res) => {
  let dbStatus = 'disconnected'
  if (process.env.DATABASE_URL) {
    try {
      await checkDatabaseConnection()
      dbStatus = 'connected'
    } catch {
      dbStatus = 'unavailable'
    }
  }
  res.json({
    success: true,
    server: 'running',
    database: dbStatus,
    timestamp: new Date().toISOString()
  })
})

app.use('/api/auth', authRoutes)
app.use('/api/properties', propertyRoutes)
app.use('/api/dashboard', dashboardRoutes)
app.use('/api/saved-properties', savedRoutes)
app.use('/api/inquiries', inquiryRoutes)
app.use('/api/appointments', appointmentRoutes)
app.use('/api/admin', adminRoutes)
app.use('/api/notifications', notificationRoutes)
app.use('/api/properties', imageRoutes)
app.use('/api/bookings', bookingRoutes)
app.use(notFound)
app.use(errorHandler)

app.listen(port, () => {
  console.log(`Backend running on http://localhost:${port}`)
})
