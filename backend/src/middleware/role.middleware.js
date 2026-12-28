import { isFixedOwnerEmail } from '../config/owners.js'

export function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return res.status(403).json({ success: false, message: 'You do not have permission to perform this action.' })
    }
    if (req.user.role === 'agent' && !isFixedOwnerEmail(req.user.email)) {
      return res.status(403).json({ success: false, message: 'Owner dashboard access is restricted to authorized owners only.' })
    }
    next()
  }
}
