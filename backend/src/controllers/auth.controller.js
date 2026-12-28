import { registerUser, loginUser } from '../services/auth.service.js'
import { createUserSession, getSessionFromToken, revokeUserSession } from '../services/session.service.js'
import { validateRegistration, validateLogin } from '../validators/auth.validator.js'
import { clearSessionCookie, readSessionCookie, setSessionCookie } from '../utils/sessionCookie.js'
import { isFixedOwnerEmail } from '../config/owners.js'
import { pool } from '../config/database.js'

async function recordLoginLog({ user = null, email, role, status, req }) {
  try {
    const ipAddress = (req.headers['x-forwarded-for']?.toString().split(',')[0] || req.ip || '').trim() || null
    const userAgent = req.headers['user-agent'] || null
    const fullName = user ? `${user.first_name ?? user.firstName ?? ''} ${user.last_name ?? user.lastName ?? ''}`.trim() || null : null

    await pool.query(
      `INSERT INTO login_logs (user_id, email, full_name, role, status, ip_address, user_agent)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [user?.id ?? null, email, fullName, role ?? user?.role ?? null, status, ipAddress, userAgent],
    )

    await pool.query(
      `INSERT INTO audit_log (actor_id, action, entity_type, entity_id, metadata)
       VALUES ($1, $2, 'auth_login', $1, $3::jsonb)`,
      [
        user?.id ?? null,
        `login_${status}`,
        JSON.stringify({ email, role: role ?? user?.role ?? null, ipAddress, userAgent }),
      ],
    )
  } catch (err) {
    console.error('Failed to record login log:', err)
  }
}

function publicUser(user) {
  return {
    id: user.id,
    firstName: user.first_name ?? user.firstName,
    lastName: user.last_name ?? user.lastName,
    email: user.email,
    role: user.role,
    phone: user.phone,
    isVerified: user.is_verified ?? user.isVerified,
  }
}

export async function register(req, res, next) {
  try {
    const validation = validateRegistration(req.body)

    if (!validation.isValid) {
      return res.status(400).json({
        success: false,
        message: 'Please correct the highlighted fields.',
        errors: validation.errors,
      })
    }

    const user = await registerUser(validation.data)

    return res.status(201).json({
      success: true,
      message: 'Account created successfully.',
      user,
    })
  } catch (error) {
    if (error.code === 'EMAIL_EXISTS' || error.code === '23505') {
      return res.status(409).json({
        success: false,
        message: 'An account with this email already exists.',
        errors: { email: 'An account with this email already exists.' },
      })
    }

    next(error)
  }
}

export async function login(req, res, next) {
  try {
    const validation = validateLogin(req.body)

    if (!validation.isValid) {
      return res.status(400).json({
        success: false,
        message: 'Please correct the highlighted fields.',
        errors: validation.errors,
      })
    }

    const user = await loginUser(validation.data)

    if (!user) {
      await recordLoginLog({
        email: validation.data.email,
        role: validation.data.role,
        status: 'failed_credentials',
        req,
      })
      return res.status(401).json({
        success: false,
        message: 'Invalid email or password.',
      })
    }

    if (validation.data.role !== user.role) {
      await recordLoginLog({
        user,
        email: user.email,
        role: validation.data.role,
        status: 'denied_role',
        req,
      })
      return res.status(403).json({
        success: false,
        message: `This account is registered as ${user.role === 'user' ? 'a customer' : user.role === 'agent' ? 'an owner' : user.role}. Please choose the correct account type.`,
      })
    }

    if (user.role === 'agent' && !isFixedOwnerEmail(user.email)) {
      await recordLoginLog({
        user,
        email: user.email,
        role: user.role,
        status: 'denied_unauthorized_owner',
        req,
      })
      return res.status(403).json({
        success: false,
        message: 'Only authorized owners (Aminur, Rafi, Maria) can sign in to the Owner dashboard.',
      })
    }

    const session = await createUserSession(user.id)
    setSessionCookie(res, session.token, session.expiresAt)

    await recordLoginLog({
      user,
      email: user.email,
      role: user.role,
      status: 'success',
      req,
    })

    return res.json({
      success: true,
      message: 'Signed in successfully.',
      user: publicUser(user),
    })
  } catch (error) {
    next(error)
  }
}

export async function me(req, res, next) {
  try {
    const session = await getSessionFromToken(readSessionCookie(req))

    if (!session) {
      return res.status(401).json({ success: false, message: 'You are not signed in.' })
    }

    if (session.role === 'agent' && !isFixedOwnerEmail(session.email)) {
      return res.status(403).json({ success: false, message: 'Owner dashboard access is restricted to authorized owners only.' })
    }

    return res.json({ success: true, user: publicUser(session) })
  } catch (error) {
    next(error)
  }
}

export async function logout(req, res, next) {
  try {
    await revokeUserSession(readSessionCookie(req))
    clearSessionCookie(res)
    return res.json({ success: true, message: 'Signed out successfully.' })
  } catch (error) {
    next(error)
  }
}

