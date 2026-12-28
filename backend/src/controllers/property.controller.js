import fs from 'node:fs/promises'
import path from 'node:path'
import crypto from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { pool } from '../config/database.js'
import { createProperty, getProperty, listProperties, updateProperty, adminSetPropertyStatus } from '../models/property.model.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const uploadsDir = path.resolve(__dirname, '../../uploads')

export async function list(req, res, next) {
  try {
    const rows = await listProperties(req.query)
    res.json({ success: true, properties: rows })
  } catch (e) {
    next(e)
  }
}

export async function detail(req, res, next) {
  try {
    const p = await getProperty(req.params.id)
    if (!p) return res.status(404).json({ success: false, message: 'Property not found.' })
    res.json({ success: true, property: p })
  } catch (e) {
    next(e)
  }
}

export async function create(req, res, next) {
  try {
    const p = await createProperty({ ...req.body, agentId: req.user.user_id })
    res.status(201).json({ success: true, property: p })
  } catch (e) {
    if (e.statusCode) return res.status(e.statusCode).json({ success: false, message: e.message })
    next(e)
  }
}

export async function update(req, res, next) {
  try {
    const p = await updateProperty(req.params.id, req.body, req.user.user_id)
    if (!p) return res.status(404).json({ success: false, message: 'Property not found or not owned by you.' })
    res.json({ success: true, property: p })
  } catch (e) {
    if (e.statusCode) return res.status(e.statusCode).json({ success: false, message: e.message })
    next(e)
  }
}

export async function uploadImage(req, res, next) {
  try {
    const { dataUrl } = req.body || {}
    const match = typeof dataUrl === 'string' && dataUrl.match(/^data:image\/(png|jpeg|jpg|webp|gif);base64,([A-Za-z0-9+/=]+)$/i)
    if (!match) {
      return res.status(400).json({ success: false, message: 'Please choose a valid PNG, JPG, WEBP, or GIF image.' })
    }
    const ext = match[1].toLowerCase() === 'jpeg' ? 'jpg' : match[1].toLowerCase()
    const buffer = Buffer.from(match[2], 'base64')
    if (buffer.length > 6 * 1024 * 1024) {
      return res.status(400).json({ success: false, message: 'Image must be smaller than 6 MB.' })
    }
    await fs.mkdir(uploadsDir, { recursive: true })
    const fileName = `${crypto.randomUUID()}.${ext}`
    await fs.writeFile(path.join(uploadsDir, fileName), buffer)
    return res.status(201).json({ success: true, imageUrl: `/uploads/${fileName}` })
  } catch (e) {
    next(e)
  }
}

export async function moderate(req, res, next) {
  try {
    const p = await adminSetPropertyStatus(req.params.id, req.body.status, req.body.reason)
    if (!p) return res.status(404).json({ success: false, message: 'Property not found.' })
    res.json({ success: true, property: p })
  } catch (e) {
    next(e)
  }
}

export async function view(req, res, next) {
  try {
    await pool.query('INSERT INTO property_views(property_id,viewer_id,session_key) VALUES($1,$2,$3)', [
      req.params.id,
      req.user?.user_id || null,
      req.user ? null : req.ip,
    ])
    res.json({ success: true })
  } catch (e) {
    next(e)
  }
}
