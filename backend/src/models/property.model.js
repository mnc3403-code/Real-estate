import { pool } from '../config/database.js'

const VALID_PROPERTY_TYPES = new Set(['apartment', 'house', 'villa', 'office', 'commercial', 'land', 'studio', 'warehouse', 'other'])
const VALID_LISTING_TYPES = new Set(['sale', 'rent'])
const VALID_OWNER_STATUSES = new Set(['draft', 'pending', 'published', 'archived', 'sold', 'rented'])

function toNullableNumber(value) {
  if (value === undefined || value === null || String(value).trim() === '') return null
  const num = Number(value)
  return Number.isFinite(num) ? num : null
}

function toNullableText(value) {
  if (value === undefined || value === null) return null
  const trimmed = String(value).trim()
  return trimmed === '' ? null : trimmed
}

function toAmenitiesArray(value) {
  if (value === undefined) return null
  if (Array.isArray(value)) {
    return value.map((item) => String(item).trim()).filter(Boolean)
  }
  if (typeof value === 'string') {
    return value.split(',').map((item) => item.trim()).filter(Boolean)
  }
  return null
}

async function upsertPrimaryImage(client, propertyId, imageUrl, altText) {
  const cleanUrl = toNullableText(imageUrl)
  if (!cleanUrl) return null

  const existing = await client.query(
    'SELECT id FROM property_images WHERE property_id = $1 AND is_primary = TRUE LIMIT 1',
    [propertyId],
  )

  if (existing.rows[0]) {
    await client.query(
      'UPDATE property_images SET image_url = $1, alt_text = COALESCE($2, alt_text) WHERE id = $3',
      [cleanUrl, toNullableText(altText), existing.rows[0].id],
    )
  } else {
    await client.query(
      `INSERT INTO property_images (property_id, image_url, alt_text, display_order, is_primary)
       VALUES ($1, $2, $3, 0, TRUE)`,
      [propertyId, cleanUrl, toNullableText(altText)],
    )
  }
  return cleanUrl
}

export async function listProperties({ search, city, type, listingType, minPrice, maxPrice, status = 'published', agentId, limit = 24, offset = 0 }) {
  const values = []
  const where = []
  const add = (value) => { values.push(value); return `$${values.length}` }

  if (status !== 'all') where.push(`p.status = ${add(status)}`)
  if (search) {
    const v = add(`%${search}%`)
    where.push(`(p.title ILIKE ${v} OR p.city ILIKE ${v} OR COALESCE(p.description,'') ILIKE ${v})`)
  }
  if (city) where.push(`p.city = ${add(city)}`)
  if (type) where.push(`p.property_type = ${add(type)}`)
  if (listingType) where.push(`p.listing_type = ${add(listingType)}`)
  if (minPrice !== undefined && minPrice !== '') where.push(`p.price >= ${add(minPrice)}`)
  if (maxPrice !== undefined && maxPrice !== '') where.push(`p.price <= ${add(maxPrice)}`)
  if (agentId) where.push(`p.agent_id = ${add(agentId)}`)

  const limitParam = add(Math.min(Number(limit) || 24, 100))
  const offsetParam = add(Number(offset) || 0)

  const result = await pool.query(
    `SELECT p.*,
      json_build_object('id', u.id, 'firstName', u.first_name, 'lastName', u.last_name, 'email', u.email, 'phone', u.phone) AS agent,
      (SELECT COUNT(*) FROM property_views pv WHERE pv.property_id = p.id)::int AS views,
      (SELECT COUNT(*) FROM inquiries i WHERE i.property_id = p.id)::int AS inquiries,
      (SELECT COUNT(*) FROM saved_properties sp WHERE sp.property_id = p.id)::int AS saves,
      (SELECT pi.image_url FROM property_images pi WHERE pi.property_id = p.id ORDER BY pi.is_primary DESC, pi.display_order ASC LIMIT 1) AS image_url
     FROM properties p
     JOIN users u ON u.id = p.agent_id
     ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
     ORDER BY p.featured DESC, p.created_at DESC
     LIMIT ${limitParam} OFFSET ${offsetParam}`,
    values,
  )
  return result.rows
}

export async function getProperty(id) {
  const r = await pool.query(
    `SELECT p.*,
      json_build_object('id', u.id, 'firstName', u.first_name, 'lastName', u.last_name, 'email', u.email, 'phone', u.phone) AS agent,
      (SELECT COUNT(*) FROM property_views pv WHERE pv.property_id = p.id)::int AS views,
      (SELECT COUNT(*) FROM inquiries i WHERE i.property_id = p.id)::int AS inquiries,
      (SELECT COUNT(*) FROM saved_properties sp WHERE sp.property_id = p.id)::int AS saves,
      (SELECT pi.image_url FROM property_images pi WHERE pi.property_id = p.id ORDER BY pi.is_primary DESC, pi.display_order ASC LIMIT 1) AS image_url
     FROM properties p
     JOIN users u ON u.id = p.agent_id
     WHERE p.id = $1`,
    [id],
  )
  return r.rows[0] ?? null
}

export async function createProperty(data) {
  const propertyType = VALID_PROPERTY_TYPES.has(data.propertyType) ? data.propertyType : 'land'
  const listingType = VALID_LISTING_TYPES.has(data.listingType) ? data.listingType : 'sale'
  const status = VALID_OWNER_STATUSES.has(data.status) ? data.status : 'published'
  const price = toNullableNumber(data.price)
  const title = toNullableText(data.title)
  const city = toNullableText(data.city)

  if (!title || title.length < 5) {
    const err = new Error('Title must be at least 5 characters.')
    err.statusCode = 400
    throw err
  }
  if (price === null || price < 0) {
    const err = new Error('Price must be a valid non-negative number.')
    err.statusCode = 400
    throw err
  }
  if (!city) {
    const err = new Error('City is required.')
    err.statusCode = 400
    throw err
  }

  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    const r = await client.query(
      `INSERT INTO properties (
        agent_id, title, description, property_type, listing_type, status,
        price, currency, bedrooms, bathrooms, area_sqft, year_built,
        address_line, city, state_region, postal_code, country,
        latitude, longitude, featured, parking, amenities
      ) VALUES (
        $1, $2, $3, $4, $5, $6,
        $7, $8, $9, $10, $11, $12,
        $13, $14, $15, $16, $17,
        $18, $19, $20, $21, COALESCE($22, ARRAY['24/7 Armed Security & CCTV', '100% Power Generator Backup', 'Dedicated Parking Spot']::text[])
      ) RETURNING *`,
      [
        data.agentId,
        title,
        toNullableText(data.description),
        propertyType,
        listingType,
        status,
        price,
        (toNullableText(data.currency) || 'BDT').toUpperCase(),
        toNullableNumber(data.bedrooms),
        toNullableNumber(data.bathrooms),
        toNullableNumber(data.areaSqft),
        toNullableNumber(data.yearBuilt),
        toNullableText(data.addressLine),
        city,
        toNullableText(data.stateRegion),
        toNullableText(data.postalCode),
        toNullableText(data.country) || 'Bangladesh',
        toNullableNumber(data.latitude),
        toNullableNumber(data.longitude),
        Boolean(data.featured),
        toNullableNumber(data.parking) ?? 1,
        toAmenitiesArray(data.amenities),
      ],
    )
    const property = r.rows[0]
    const imageUrl = await upsertPrimaryImage(client, property.id, data.imageUrl, title)
    await client.query('COMMIT')
    return { ...property, image_url: imageUrl }
  } catch (err) {
    await client.query('ROLLBACK')
    throw err
  } finally {
    client.release()
  }
}

export async function updateProperty(id, data, agentId) {
  const propertyType = data.propertyType !== undefined
    ? (VALID_PROPERTY_TYPES.has(data.propertyType) ? data.propertyType : null)
    : null
  const listingType = data.listingType !== undefined
    ? (VALID_LISTING_TYPES.has(data.listingType) ? data.listingType : null)
    : null
  const status = data.status !== undefined
    ? (VALID_OWNER_STATUSES.has(data.status) ? data.status : null)
    : null

  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    const r = await client.query(
      `UPDATE properties SET
        title = COALESCE($1, title),
        description = COALESCE($2, description),
        property_type = COALESCE($3, property_type),
        listing_type = COALESCE($4, listing_type),
        status = COALESCE($5, status),
        price = COALESCE($6, price),
        currency = COALESCE($7, currency),
        bedrooms = $8,
        bathrooms = $9,
        area_sqft = $10,
        year_built = $11,
        address_line = $12,
        city = COALESCE($13, city),
        state_region = $14,
        postal_code = $15,
        country = COALESCE($16, country),
        latitude = $17,
        longitude = $18,
        featured = COALESCE($19, featured),
        parking = COALESCE($20, parking),
        amenities = COALESCE($21, amenities),
        rejection_reason = NULL
       WHERE id = $22 AND agent_id = $23
       RETURNING *`,
      [
        toNullableText(data.title),
        toNullableText(data.description),
        propertyType,
        listingType,
        status,
        toNullableNumber(data.price),
        toNullableText(data.currency)?.toUpperCase() ?? null,
        toNullableNumber(data.bedrooms),
        toNullableNumber(data.bathrooms),
        toNullableNumber(data.areaSqft),
        toNullableNumber(data.yearBuilt),
        toNullableText(data.addressLine),
        toNullableText(data.city),
        toNullableText(data.stateRegion),
        toNullableText(data.postalCode),
        toNullableText(data.country),
        toNullableNumber(data.latitude),
        toNullableNumber(data.longitude),
        data.featured === undefined ? null : Boolean(data.featured),
        toNullableNumber(data.parking),
        toAmenitiesArray(data.amenities),
        id,
        agentId,
      ],
    )
    if (!r.rows[0]) {
      await client.query('ROLLBACK')
      return null
    }
    const property = r.rows[0]
    let imageUrl = null
    if (data.imageUrl !== undefined) {
      imageUrl = await upsertPrimaryImage(client, property.id, data.imageUrl, property.title)
    }
    await client.query('COMMIT')
    return { ...property, ...(imageUrl ? { image_url: imageUrl } : {}) }
  } catch (err) {
    await client.query('ROLLBACK')
    throw err
  } finally {
    client.release()
  }
}

export async function adminSetPropertyStatus(id, status, reason) {
  const r = await pool.query(
    `UPDATE properties SET status = $1, rejection_reason = $2 WHERE id = $3 RETURNING *`,
    [status, status === 'rejected' ? reason : null, id],
  )
  return r.rows[0] ?? null
}
