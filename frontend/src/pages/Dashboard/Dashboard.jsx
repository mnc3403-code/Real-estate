import { useEffect, useMemo, useState } from 'react'
import { getCurrentUser, logoutUser } from '../../features/authentication/services/authApi.js'
import { getProperties, createProperty, updateProperty, uploadPropertyImage } from '../../features/properties/services/propertyApi.js'
import * as api from '../../features/dashboard/dashboardApi.js'
import './Dashboard.css'

const money = (v, c = 'BDT') => new Intl.NumberFormat('en-BD', { style: 'currency', currency: c, maximumFractionDigits: 0 }).format(Number(v) || 0)
const date = (v) => (v ? new Date(v).toLocaleString('en-BD', { dateStyle: 'medium', timeStyle: 'short' }) : '—')
const roleLabel = (role) => (role === 'user' ? 'Customer' : role === 'agent' ? 'Owner' : role)

function Stat({ label, value, detail, tone = '' }) {
  return <article className={`dashboard-stat stat-${tone}`}><span>{label}</span><strong>{value}</strong><small>{detail}</small></article>
}
function Heading({ title, description, action }) {
  return <div className="section-heading"><div><p className="dashboard-kicker">Estate workspace</p><h1>{title}</h1><p>{description}</p></div>{action}</div>
}
function Badge({ children, tone = '' }) {
  return <span className={`status-badge ${tone}`}>{children}</span>
}
function Table({ headers, rows }) {
  return (
    <div className="table-card">
      <table>
        <thead><tr>{headers.map((h) => <th key={h}>{h}</th>)}</tr></thead>
        <tbody>{rows.length ? rows : <tr><td colSpan={headers.length} className="empty-state">No records found.</td></tr>}</tbody>
      </table>
    </div>
  )
}

function Sidebar({ user, active, setActive, onLogout }) {
  const menus = user.role === 'agent'
    ? [['overview', 'Overview'], ['listings', 'Plots & Listings'], ['bookings', 'Bookings & Payments'], ['leads', 'Leads'], ['appointments', 'Appointments']]
    : user.role === 'admin'
      ? [['overview', 'Overview'], ['users', 'Users'], ['properties', 'Properties'], ['reports', 'Reports']]
      : [['overview', 'Overview'], ['explore', 'Explore Properties'], ['bookings', 'Bookings & Pay'], ['saved', 'Saved Properties'], ['inquiries', 'My Inquiries'], ['appointments', 'Appointments']]

  return (
    <aside className="dashboard-sidebar">
      <a className="dashboard-logo" href="/">⚡ <span>Estate</span></a>
      <div className="sidebar-user">
        <div className="avatar">{user.firstName?.[0]}{user.lastName?.[0]}</div>
        <div><strong>{user.firstName} {user.lastName}</strong><span>{roleLabel(user.role)}</span></div>
      </div>
      <nav className="dashboard-nav">
        {menus.map(([id, label]) => (
          <button key={id} className={active === id ? 'active' : ''} onClick={() => setActive(id)}>{label}</button>
        ))}
      </nav>
      <div className="sidebar-bottom">
        <a href="/">View website</a>
        <button onClick={onLogout}>Sign out</button>
      </div>
    </aside>
  )
}

function Customer({ user, active }) {
  const [properties, setProperties] = useState([])
  const [saved, setSaved] = useState([])
  const [inq, setInq] = useState([])
  const [appts, setAppts] = useState([])
  const [bookings, setBookings] = useState([])
  const [query, setQuery] = useState('')
  const [error, setError] = useState('')
  const [bookingMsg, setBookingMsg] = useState('')
  const [selected, setSelected] = useState(null)
  const [modal, setModal] = useState(null)
  const [advancePct, setAdvancePct] = useState(10)

  const load = async () => {
    try {
      const [p, s, i, a, b] = await Promise.all([
        getProperties({ search: query }),
        api.getSaved(),
        api.getInquiries(),
        api.getAppointments(),
        api.getBookings(),
      ])
      setProperties(p.properties)
      setSaved(s.saved)
      setInq(i.inquiries)
      setAppts(a.appointments)
      setBookings(b.bookings)
    } catch (e) {
      setError(e.message)
    }
  }

  useEffect(() => { load() }, [query])

  const savedIds = useMemo(() => new Set(saved.map((x) => x.property_id)), [saved])
  const toggle = async (id) => {
    try {
      if (savedIds.has(id)) await api.unsaveProperty(id)
      else await api.saveProperty(id)
      await load()
    } catch (e) {
      setError(e.message)
    }
  }

  const property = selected
  const submitInquiry = async (e) => {
    e.preventDefault()
    try {
      await api.createInquiry({
        propertyId: property.id,
        subject: e.target.subject.value,
        message: e.target.message.value,
        customerPhone: user.phone,
      })
      setModal(null)
      await load()
    } catch (err) {
      setError(err.message)
    }
  }

  const submitAppointment = async (e) => {
    e.preventDefault()
    try {
      await api.createAppointment({
        propertyId: property.id,
        scheduledStart: e.target.start.value,
        scheduledEnd: e.target.end.value,
        notes: e.target.notes.value,
      })
      setModal(null)
      await load()
    } catch (err) {
      setError(err.message)
    }
  }

  const submitBooking = async (e) => {
    e.preventDefault()
    try {
      setError('')
      setBookingMsg('')
      await api.createBooking({
        propertyId: property.id,
        paymentMethod: e.target.paymentMethod.value,
        paymentReference: e.target.paymentReference.value,
        advancePercent: advancePct,
        notes: e.target.notes.value,
      })
      setModal(null)
      setBookingMsg('Booking confirmed and advance payment saved to database.')
      await load()
    } catch (err) {
      setError(err.message)
    }
  }

  const handleCancelBooking = async (b) => {
    const fee = Math.round(Number(b.advance_amount) * (Number(b.cancellation_fee_percent) / 100))
    const refund = Math.max(0, Number(b.advance_amount) - fee)
    if (!window.confirm(`Cancel booking for "${b.property_title}"?\n\n${b.cancellation_fee_percent}% cancellation fee (${money(fee, b.currency)}) will be deducted.\nRefund amount: ${money(refund, b.currency)}.`)) {
      return
    }
    try {
      setError('')
      const res = await api.cancelBooking(b.id)
      setBookingMsg(res.message)
      await load()
    } catch (err) {
      setError(err.message)
    }
  }

  if (active === 'bookings') {
    return (
      <>
        <Heading title="Bookings & Advance Payments" description="Your confirmed and cancelled bookings. Cancelling deducts 20% of the advance payment." />
        {bookingMsg && <p className="dashboard-kicker" style={{ marginBottom: 14 }}>{bookingMsg}</p>}
        {error && <p className="form-error">{error}</p>}
        <Table
          headers={['Property', 'Advance Paid', 'Method & TrxID', 'Status', 'Fee Deducted (20%)', 'Refund Amount', 'Action']}
          rows={bookings.map((b) => (
            <tr key={b.id}>
              <td><strong>{b.property_title}</strong><br /><small className="owner-sub">{b.property_city}</small></td>
              <td><strong>{money(b.advance_amount, b.currency)}</strong><br /><small className="owner-sub">{b.advance_percent}% of {money(b.property_price, b.currency)}</small></td>
              <td>{b.payment_method.toUpperCase()} · {b.payment_reference}</td>
              <td><Badge>{b.status}</Badge></td>
              <td>{b.status === 'cancelled' ? money(b.cancellation_fee, b.currency) : '—'}</td>
              <td>{b.status === 'cancelled' ? money(b.refund_amount, b.currency) : '—'}</td>
              <td>
                {b.status === 'confirmed' ? (
                  <button className="table-link danger" onClick={() => handleCancelBooking(b)}>Cancel (20% fee)</button>
                ) : (
                  <span>{date(b.cancelled_at)}</span>
                )}
              </td>
            </tr>
          ))}
        />
      </>
    )
  }

  if (active === 'saved') {
    return (
      <>
        <Heading title="Saved properties" description="Your live shortlist from the property database." />
        <div className="property-grid">
          {saved.map((p) => <PropertyCard key={p.property_id} p={p} saved onToggle={toggle} />)}
        </div>
      </>
    )
  }

  if (active === 'inquiries') {
    return (
      <>
        <Heading title="My inquiries" description="Messages and enquiries submitted to owners." />
        <Table
          headers={['Property', 'Owner', 'Message', 'Status', 'Created']}
          rows={inq.map((i) => (
            <tr key={i.id}>
              <td>{i.property_title}</td>
              <td>{i.agent_first_name} {i.agent_last_name}</td>
              <td>{i.message}</td>
              <td><Badge>{i.status}</Badge></td>
              <td>{date(i.created_at)}</td>
            </tr>
          ))}
        />
      </>
    )
  }

  if (active === 'appointments') {
    return (
      <>
        <Heading title="Appointments" description="Your real appointments stored in the database." />
        <Table
          headers={['Property', 'Owner', 'Start', 'End', 'Status']}
          rows={appts.map((a) => (
            <tr key={a.id}>
              <td>{a.property_title}</td>
              <td>{a.agent_first_name} {a.agent_last_name}</td>
              <td>{date(a.scheduled_start)}</td>
              <td>{date(a.scheduled_end)}</td>
              <td><Badge>{a.status}</Badge></td>
            </tr>
          ))}
        />
      </>
    )
  }

  return (
    <>
      <Heading title={`Welcome back, ${user.firstName}`} description="Discover published properties and manage your activity." />
      <div className="stats-grid">
        <Stat label="Saved properties" value={saved.length} detail="Live from PostgreSQL" />
        <Stat label="Open inquiries" value={inq.filter((i) => !['closed', 'spam'].includes(i.status)).length} detail="Across your enquiries" />
        <Stat label="Upcoming visits" value={appts.filter((a) => ['requested', 'confirmed'].includes(a.status)).length} detail="Scheduled appointments" />
        <Stat label="Available listings" value={properties.length} detail="Current search result" />
      </div>
      <section className="dashboard-panel">
        <div className="panel-heading"><div><h3>Explore properties</h3><p>Search, save, enquire and request a viewing.</p></div></div>
        <div className="property-search">
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search by title, city or description..." />
        </div>
        <div className="property-grid">
          {properties.map((p) => (
            <PropertyCard
              key={p.id}
              p={p}
              saved={savedIds.has(p.id)}
              onToggle={toggle}
              onInquiry={() => { setSelected(p); setModal('inquiry') }}
              onAppointment={() => { setSelected(p); setModal('appointment') }}
              onBook={() => { setSelected(p); setAdvancePct(10); setModal('booking') }}
            />
          ))}
        </div>
      </section>
      {bookingMsg && <p className="dashboard-kicker">{bookingMsg}</p>}
      {error && <p className="form-error">{error}</p>}
      {modal && (
        <div className="modal-backdrop">
          <form className="modal-card" onSubmit={modal === 'inquiry' ? submitInquiry : modal === 'appointment' ? submitAppointment : submitBooking}>
            <h2>{modal === 'inquiry' ? 'Contact owner' : modal === 'appointment' ? 'Request a viewing' : 'Book property & pay advance'}</h2>
            <p>{property.title} · Full price: {money(property.price, property.currency || 'BDT')}</p>
            {modal === 'inquiry' ? (
              <>
                <label>Subject<input name="subject" required defaultValue="Property enquiry" /></label>
                <label>Message<textarea name="message" required minLength="5" rows="5" placeholder="Write your question..." /></label>
              </>
            ) : modal === 'appointment' ? (
              <>
                <label>Start<input name="start" type="datetime-local" required /></label>
                <label>End<input name="end" type="datetime-local" required /></label>
                <label>Notes<textarea name="notes" rows="3" /></label>
              </>
            ) : (
              <>
                <label>
                  Advance Percentage (5% – 100%)
                  <input type="number" min="5" max="100" value={advancePct} onChange={(e) => setAdvancePct(Number(e.target.value) || 10)} required />
                </label>
                <div style={{ padding: '12px', borderRadius: 10, background: '#f8fafc', border: '1px solid #e5e7eb' }}>
                  <div><strong>Advance to pay now: {money(Math.round(Number(property.price || 0) * (advancePct / 100)), property.currency || 'BDT')}</strong></div>
                  <small style={{ color: '#b45309' }}>Cancellation policy: If cancelled later, 20% of the advance will be deducted as a cancellation fee.</small>
                </div>
                <label>
                  Payment Method
                  <select name="paymentMethod" defaultValue="bkash" required>
                    <option value="bkash">bKash</option>
                    <option value="nagad">Nagad</option>
                    <option value="card">Debit / Credit Card</option>
                    <option value="bank_transfer">Bank Transfer</option>
                  </select>
                </label>
                <label>Transaction ID / Reference *<input name="paymentReference" required minLength="4" placeholder="e.g. TRX9A8B7C6D" /></label>
                <label>Notes<textarea name="notes" rows="2" placeholder="Optional booking note..." /></label>
              </>
            )}
            <div className="modal-actions">
              <button type="button" onClick={() => setModal(null)}>Cancel</button>
              <button className="primary-action">{modal === 'booking' ? 'Pay Advance & Confirm' : 'Submit'}</button>
            </div>
          </form>
        </div>
      )}
    </>
  )
}

function PropertyCard({ p, saved, onToggle, onInquiry, onAppointment, onBook }) {
  const id = p.id || p.property_id
  return (
    <article className="dashboard-property">
      <div className="property-image" style={p.image_url ? { backgroundImage: `url(${p.image_url})`, backgroundSize: 'cover', backgroundPosition: 'center' } : {}}>
        <span>{p.listing_type || 'sale'}</span>
        {onToggle && <button onClick={() => onToggle(id)} aria-label="Save property">{saved ? '♥' : '♡'}</button>}
      </div>
      <div className="property-copy">
        <div><h4>{p.title}</h4><strong>{money(p.price, p.currency || 'BDT')}</strong></div>
        <p>{p.city} · {p.property_type}</p>
        <small>{p.bedrooms ?? '—'} beds · {p.bathrooms ?? '—'} baths · {p.area_sqft ?? '—'} sqft</small>
        {(onInquiry || onAppointment || onBook) && (
          <div className="card-actions">
            {onBook && <button onClick={onBook}>Book & Pay</button>}
            {onInquiry && <button onClick={onInquiry}>Enquire</button>}
            {onAppointment && <button onClick={onAppointment}>Viewing</button>}
          </div>
        )}
      </div>
    </article>
  )
}

function OwnerWorkspace({ user, active }) {
  const [listings, setListings] = useState([])
  const [leads, setLeads] = useState([])
  const [appts, setAppts] = useState([])
  const [bookings, setBookings] = useState([])
  const [formTarget, setFormTarget] = useState(null) // null | { mode: 'create' } | { mode: 'edit', property }
  const [error, setError] = useState('')

  const load = async () => {
    try {
      setError('')
      const [p, i, a, b] = await Promise.all([
        getProperties({ agentId: user.id, status: 'all' }),
        api.getInquiries(),
        api.getAppointments(),
        api.getBookings(),
      ])
      setListings(p.properties)
      setLeads(i.inquiries)
      setAppts(a.appointments)
      setBookings(b.bookings)
    } catch (e) {
      setError(e.message)
    }
  }

  useEffect(() => { load() }, [])

  if (active === 'listings') {
    return (
      <>
        <Heading
          title="Plots & Listings"
          description="Add new plots or properties and update all details directly in the PostgreSQL database."
          action={<button className="primary-action agent-action" onClick={() => setFormTarget({ mode: 'create' })}>+ Add plot / property</button>}
        />
        <Table
          headers={['Plot / Property', 'Type & Price', 'Specs', 'Full Location', 'Status & Metrics', 'Action']}
          rows={listings.map((p) => (
            <tr key={p.id}>
              <td>
                <div className="owner-prop-cell">
                  {p.image_url && <img src={p.image_url} alt={p.title} className="owner-thumb" />}
                  <div>
                    <strong>{p.title}</strong>
                    <small className="owner-sub">{p.description || 'No description'}</small>
                  </div>
                </div>
              </td>
              <td>
                <div><strong>{money(p.price, p.currency || 'BDT')}</strong></div>
                <small className="owner-sub">{p.property_type} · for {p.listing_type}{p.featured ? ' · Featured' : ''}</small>
              </td>
              <td>
                <div>{p.area_sqft ? `${p.area_sqft} sqft` : '—'} · {p.parking ?? 1} parking</div>
                <small className="owner-sub">
                  {p.bedrooms ?? '—'} beds · {p.bathrooms ?? '—'} baths{p.year_built ? ` · ${p.year_built}` : ''}
                </small>
                {Array.isArray(p.amenities) && p.amenities.length > 0 && (
                  <small className="owner-sub">{p.amenities.slice(0, 3).join(', ')}{p.amenities.length > 3 ? ` +${p.amenities.length - 3}` : ''}</small>
                )}
              </td>
              <td>
                <div>{[p.address_line, p.city].filter(Boolean).join(', ') || p.city}</div>
                <small className="owner-sub">
                  {[p.state_region, p.postal_code, p.country].filter(Boolean).join(', ')}
                  {p.latitude != null && p.longitude != null ? ` (${p.latitude}, ${p.longitude})` : ''}
                </small>
              </td>
              <td>
                <div><Badge>{p.status}</Badge></div>
                <small className="owner-sub">{p.views ?? 0} views · {p.inquiries ?? 0} inquiries · {p.saves ?? 0} saves</small>
              </td>
              <td>
                <button className="table-link" onClick={() => setFormTarget({ mode: 'edit', property: p })}>Edit details</button>
              </td>
            </tr>
          ))}
        />
        {formTarget && (
          <ListingForm
            property={formTarget.mode === 'edit' ? formTarget.property : null}
            onClose={() => setFormTarget(null)}
            onDone={() => { setFormTarget(null); load() }}
          />
        )}
      </>
    )
  }

  if (active === 'bookings') {
    return (
      <>
        <Heading title="Bookings & Advance Payments" description="Customer bookings, advance payments received, and cancellation fee deductions." />
        <Table
          headers={['Customer', 'Property', 'Advance Paid', 'Method & TrxID', 'Status', 'Fee Deducted (20%)', 'Refund']}
          rows={bookings.map((b) => (
            <tr key={b.id}>
              <td>{b.customer_first_name} {b.customer_last_name}<br /><small className="owner-sub">{b.customer_phone || b.customer_email}</small></td>
              <td>{b.property_title}</td>
              <td><strong>{money(b.advance_amount, b.currency)}</strong><br /><small className="owner-sub">{b.advance_percent}% advance</small></td>
              <td>{b.payment_method.toUpperCase()} · {b.payment_reference}</td>
              <td><Badge>{b.status}</Badge></td>
              <td>{b.status === 'cancelled' ? money(b.cancellation_fee, b.currency) : '—'}</td>
              <td>{b.status === 'cancelled' ? money(b.refund_amount, b.currency) : '—'}</td>
            </tr>
          ))}
        />
      </>
    )
  }

  if (active === 'leads') {
    return (
      <>
        <Heading title="Leads" description="Customer inquiries assigned to your plots and listings." />
        <Table
          headers={['Customer', 'Phone', 'Property', 'Message', 'Status', 'Created']}
          rows={leads.map((i) => (
            <tr key={i.id}>
              <td>{i.customer_first_name} {i.customer_last_name}</td>
              <td>{i.customer_phone || '—'}</td>
              <td>{i.property_title}</td>
              <td>{i.message}</td>
              <td>
                <select value={i.status} onChange={async (e) => { await api.updateInquiry(i.id, e.target.value); load() }}>
                  <option value="new">new</option>
                  <option value="contacted">contacted</option>
                  <option value="in_progress">in_progress</option>
                  <option value="closed">closed</option>
                  <option value="spam">spam</option>
                </select>
              </td>
              <td>{date(i.created_at)}</td>
            </tr>
          ))}
        />
      </>
    )
  }

  if (active === 'appointments') {
    return (
      <>
        <Heading title="Appointments" description="Customer viewing requests and confirmed visits." />
        <Table
          headers={['Customer', 'Property', 'Start', 'End', 'Location & Notes', 'Status']}
          rows={appts.map((a) => (
            <tr key={a.id}>
              <td>{a.customer_first_name} {a.customer_last_name}</td>
              <td>{a.property_title}</td>
              <td>{date(a.scheduled_start)}</td>
              <td>{date(a.scheduled_end)}</td>
              <td>{[a.meeting_location, a.notes].filter(Boolean).join(' — ') || '—'}</td>
              <td>
                <select value={a.status} onChange={async (e) => { await api.updateAppointment(a.id, e.target.value); load() }}>
                  <option value="requested">requested</option>
                  <option value="confirmed">confirmed</option>
                  <option value="completed">completed</option>
                  <option value="cancelled">cancelled</option>
                  <option value="no_show">no_show</option>
                </select>
              </td>
            </tr>
          ))}
        />
      </>
    )
  }

  return (
    <>
      <Heading
        title={`Owner workspace — ${user.firstName}`}
        description="Manage all your plots, property details, inquiries and appointments in one place."
        action={<button className="primary-action agent-action" onClick={() => setFormTarget({ mode: 'create' })}>+ Add plot / property</button>}
      />
      <div className="stats-grid">
        <Stat tone="teal" label="Plots & Listings" value={listings.length} detail="Saved in PostgreSQL" />
        <Stat tone="teal" label="Open leads" value={leads.filter((i) => !['closed', 'spam'].includes(i.status)).length} detail="Needs follow-up" />
        <Stat tone="teal" label="Appointments" value={appts.length} detail="Database records" />
        <Stat tone="teal" label="Property views" value={listings.reduce((n, p) => n + (p.views || 0), 0)} detail="Across your listings" />
      </div>
      <section className="dashboard-panel">
        <div className="panel-heading">
          <div><h3>All plots & listing details</h3><p>Full details synced with PostgreSQL. Click Edit to update any record.</p></div>
        </div>
        {listings.length === 0 ? (
          <p className="empty-state">No plots or properties yet. Click "+ Add plot / property" to create one.</p>
        ) : (
          listings.map((p) => (
            <div className="performance-row owner-overview-row" key={p.id}>
              <div>
                <strong>{p.title} ({p.property_type} · {p.listing_type})</strong>
                <span>{[p.address_line, p.city, p.state_region, p.country].filter(Boolean).join(', ')} · {p.area_sqft ? `${p.area_sqft} sqft` : 'Area N/A'}</span>
              </div>
              <div><strong>{money(p.price, p.currency || 'BDT')}</strong><span><Badge>{p.status}</Badge></span></div>
              <div><strong>{p.views ?? 0} views</strong><span>{p.inquiries ?? 0} inquiries · {p.saves ?? 0} saves</span></div>
              <div><button className="table-link" onClick={() => setFormTarget({ mode: 'edit', property: p })}>Edit</button></div>
            </div>
          ))
        )}
      </section>
      {error && <p className="form-error">{error}</p>}
      {formTarget && (
        <ListingForm
          property={formTarget.mode === 'edit' ? formTarget.property : null}
          onClose={() => setFormTarget(null)}
          onDone={() => { setFormTarget(null); load() }}
        />
      )}
    </>
  )
}

const DEFAULT_AMENITIES = [
  '24/7 Armed Security & CCTV',
  '100% Power Generator Backup',
  'Dedicated Parking Spot',
  'Wide Road Access',
  'Clear Title & Mutation',
].join(', ')

function ListingForm({ property, onClose, onDone }) {
  const isEdit = Boolean(property)
  const [f, setF] = useState({
    title: property?.title ?? 'Prime Residential Plot',
    description: property?.description ?? 'Well-planned plot with clear documentation, wide road access, utilities connection, and ready for immediate registration.',
    propertyType: property?.property_type ?? 'land',
    listingType: property?.listing_type ?? 'sale',
    status: property?.status ?? 'published',
    price: property?.price ?? '12500000',
    currency: property?.currency ?? 'BDT',
    bedrooms: property?.bedrooms ?? '4',
    bathrooms: property?.bathrooms ?? '3',
    areaSqft: property?.area_sqft ?? '2400',
    parking: property?.parking ?? '2',
    yearBuilt: property?.year_built ?? '2024',
    addressLine: property?.address_line ?? 'Road 12, Sector 10',
    city: property?.city ?? 'Dhaka',
    stateRegion: property?.state_region ?? 'Dhaka',
    postalCode: property?.postal_code ?? '1230',
    country: property?.country ?? 'Bangladesh',
    latitude: property?.latitude ?? '23.8103',
    longitude: property?.longitude ?? '90.4125',
    imageUrl: property?.image_url ?? 'https://images.unsplash.com/photo-1500382017468-9049fed747ef?auto=format&fit=crop&w=1200&q=80',
    amenities: Array.isArray(property?.amenities) && property.amenities.length > 0 ? property.amenities.join(', ') : DEFAULT_AMENITIES,
    featured: Boolean(property?.featured),
  })
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const [uploading, setUploading] = useState(false)

  const setField = (key) => (e) => {
    const value = e.target.type === 'checkbox' ? e.target.checked : e.target.value
    setF((prev) => ({ ...prev, [key]: value }))
  }

  const handleImageFile = (e) => {
    const file = e.target.files?.[0]
    if (!file) return
    setUploading(true)
    setError('')
    const reader = new FileReader()
    reader.onload = async () => {
      try {
        const res = await uploadPropertyImage(reader.result)
        setF((prev) => ({ ...prev, imageUrl: res.imageUrl }))
      } catch (err) {
        setError(err.message)
      } finally {
        setUploading(false)
      }
    }
    reader.onerror = () => {
      setError('Could not read selected image file.')
      setUploading(false)
    }
    reader.readAsDataURL(file)
  }

  const submit = async (e) => {
    e.preventDefault()
    setSaving(true)
    setError('')
    try {
      if (isEdit) {
        await updateProperty(property.id, f)
      } else {
        await createProperty(f)
      }
      onDone()
    } catch (err) {
      setError(err.message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="modal-backdrop">
      <form className="modal-card modal-wide" onSubmit={submit}>
        <h2>{isEdit ? 'Update plot / property details' : 'Add new plot / property'}</h2>
        <p>Default details are pre-filled—edit any field or upload a picture and save directly to Supabase.</p>

        <div className="modal-grid">
          <label className="span-2">
            Title *
            <input required minLength={5} value={f.title} onChange={setField('title')} placeholder="e.g. Purbachal Sector 12 Residential Plot" />
          </label>

          <label>
            Property / Plot Type *
            <select value={f.propertyType} onChange={setField('propertyType')}>
              <option value="land">Land / Plot</option>
              <option value="apartment">Apartment</option>
              <option value="house">House</option>
              <option value="villa">Villa</option>
              <option value="office">Office</option>
              <option value="commercial">Commercial</option>
              <option value="studio">Studio</option>
              <option value="warehouse">Warehouse</option>
              <option value="other">Other</option>
            </select>
          </label>

          <label>
            Listing Type *
            <select value={f.listingType} onChange={setField('listingType')}>
              <option value="sale">For Sale</option>
              <option value="rent">For Rent</option>
            </select>
          </label>

          <label>
            Price *
            <input type="number" min="0" step="any" required value={f.price} onChange={setField('price')} />
          </label>

          <label>
            Currency
            <input maxLength={3} value={f.currency} onChange={setField('currency')} placeholder="BDT" />
          </label>

          <label>
            Status
            <select value={f.status} onChange={setField('status')}>
              <option value="published">Published (Live)</option>
              <option value="draft">Draft</option>
              <option value="pending">Pending</option>
              <option value="sold">Sold</option>
              <option value="rented">Rented</option>
              <option value="archived">Archived</option>
            </select>
          </label>

          <label>
            Area (sqft)
            <input type="number" min="1" step="any" value={f.areaSqft} onChange={setField('areaSqft')} />
          </label>

          <label>
            Bedrooms
            <input type="number" min="0" step="1" value={f.bedrooms} onChange={setField('bedrooms')} />
          </label>

          <label>
            Bathrooms
            <input type="number" min="0" step="0.5" value={f.bathrooms} onChange={setField('bathrooms')} />
          </label>

          <label>
            Covered Parkings
            <input type="number" min="0" step="1" value={f.parking} onChange={setField('parking')} />
          </label>

          <label>
            Year Built
            <input type="number" min="1800" max="2200" step="1" value={f.yearBuilt} onChange={setField('yearBuilt')} />
          </label>

          <label>
            City *
            <input required value={f.city} onChange={setField('city')} />
          </label>

          <label className="span-2">
            Address Line
            <input value={f.addressLine} onChange={setField('addressLine')} placeholder="Road, Sector, Block..." />
          </label>

          <label>
            State / Region
            <input value={f.stateRegion} onChange={setField('stateRegion')} />
          </label>

          <label>
            Postal Code
            <input value={f.postalCode} onChange={setField('postalCode')} />
          </label>

          <label>
            Country
            <input value={f.country} onChange={setField('country')} />
          </label>

          <label>
            Latitude
            <input type="number" step="any" min="-90" max="90" value={f.latitude} onChange={setField('latitude')} />
          </label>

          <label>
            Longitude
            <input type="number" step="any" min="-180" max="180" value={f.longitude} onChange={setField('longitude')} />
          </label>

          <div className="span-2 upload-field">
            <label>
              Upload Plot / Property Picture (PNG, JPG, WEBP)
              <input type="file" accept="image/png,image/jpeg,image/webp,image/gif" onChange={handleImageFile} disabled={uploading} />
            </label>
            {uploading && <small className="owner-sub">Uploading picture...</small>}
            {f.imageUrl && <img src={f.imageUrl} alt="Preview" className="upload-preview" />}
          </div>

          <label className="span-2">
            Or Image URL
            <input value={f.imageUrl} onChange={setField('imageUrl')} placeholder="/uploads/... or https://..." />
          </label>

          <label className="span-2">
            Key Features & Amenities (comma separated)
            <textarea rows="2" value={f.amenities} onChange={setField('amenities')} placeholder="24/7 Security, Generator Backup, Wide Road Access..." />
          </label>

          <label className="span-2">
            About This Property / Description
            <textarea rows="3" value={f.description} onChange={setField('description')} placeholder="Describe plot dimensions, road access, amenities..." />
          </label>

          <label className="checkbox-inline span-2">
            <input type="checkbox" checked={f.featured} onChange={setField('featured')} />
            <span>Mark as featured listing</span>
          </label>
        </div>

        <div className="modal-actions">
          <button type="button" onClick={onClose}>Cancel</button>
          <button className="primary-action agent-action" disabled={saving || uploading}>
            {saving ? 'Saving...' : isEdit ? 'Save changes to DB' : 'Add plot to DB'}
          </button>
        </div>
        {error && <p className="form-error">{error}</p>}
      </form>
    </div>
  )
}

function Admin({ active }) {
  const [users, setUsers] = useState([])
  const [props, setProps] = useState([])
  const [reports, setReports] = useState([])

  const load = async () => {
    const [u, p, r] = await Promise.all([api.getAdminUsers(), api.getAdminProperties(), api.getAdminReports()])
    setUsers(u.users)
    setProps(p.properties)
    setReports(r.reports)
  }

  useEffect(() => { load() }, [])

  if (active === 'users') {
    return (
      <>
        <Heading title="Users" description="All accounts currently stored in the system." />
        <Table
          headers={['Name', 'Email', 'Role', 'Verified', 'Joined']}
          rows={users.map((u) => (
            <tr key={u.id}>
              <td>{u.first_name} {u.last_name}</td>
              <td>{u.email}</td>
              <td>
                <select value={u.role} onChange={async (e) => { await api.updateAdminUser(u.id, { role: e.target.value }); load() }}>
                  <option value="user">Customer</option>
                  <option value="agent">Owner</option>
                  <option value="admin">Admin</option>
                </select>
              </td>
              <td>{u.is_verified ? 'Yes' : 'No'}</td>
              <td>{date(u.created_at)}</td>
            </tr>
          ))}
        />
      </>
    )
  }

  if (active === 'properties') {
    return (
      <>
        <Heading title="Property moderation" description="Approve or reject listings submitted by owners." />
        <Table
          headers={['Property', 'Owner', 'Price', 'Status', 'Action']}
          rows={props.map((p) => (
            <tr key={p.id}>
              <td>{p.title}</td>
              <td>{p.agent_first_name} {p.agent_last_name}</td>
              <td>{money(p.price, p.currency)}</td>
              <td><Badge>{p.status}</Badge></td>
              <td>
                {p.status === 'pending' ? (
                  <>
                    <button className="table-link" onClick={async () => { await api.moderateProperty(p.id, 'published'); load() }}>Approve</button>
                    <button className="table-link danger" onClick={async () => { await api.moderateProperty(p.id, 'rejected', 'Rejected during admin review'); load() }}>Reject</button>
                  </>
                ) : <span>—</span>}
              </td>
            </tr>
          ))}
        />
      </>
    )
  }

  if (active === 'reports') {
    return (
      <>
        <Heading title="Reports" description="Moderation reports from the database." />
        <Table
          headers={['Property', 'Reporter', 'Reason', 'Status', 'Created']}
          rows={reports.map((r) => (
            <tr key={r.id}>
              <td>{r.property_title || 'User report'}</td>
              <td>{r.reporter_name || 'Anonymous'}</td>
              <td>{r.reason}</td>
              <td><Badge>{r.status}</Badge></td>
              <td>{date(r.created_at)}</td>
            </tr>
          ))}
        />
      </>
    )
  }

  return <><Heading title="Admin overview" description="Live platform metrics, not demo counters." /><AdminStats /></>
}

function AdminStats() {
  const [s, setS] = useState(null)
  useEffect(() => { api.getOverview().then((x) => setS(x.stats)) }, [])
  return (
    <div className="stats-grid">
      <Stat tone="purple" label="Total users" value={s?.users ?? '—'} detail="All roles" />
      <Stat tone="purple" label="Published properties" value={s?.publishedProperties ?? '—'} detail="Public listings" />
      <Stat tone="purple" label="Pending properties" value={s?.pendingProperties ?? '—'} detail="Awaiting review" />
      <Stat tone="purple" label="Open reports" value={s?.openReports ?? '—'} detail="Need attention" />
    </div>
  )
}

export default function Dashboard() {
  const [user, setUser] = useState(null)
  const [loading, setLoading] = useState(true)
  const [active, setActive] = useState('overview')
  const [error, setError] = useState('')

  useEffect(() => {
    getCurrentUser()
      .then((r) => setUser(r.user))
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false))
  }, [])

  if (loading) return <div className="dashboard-loading">Loading workspace...</div>
  if (!user) return <div className="dashboard-loading"><h2>{error || 'Authentication required'}</h2><a href="/login">Go to sign in</a></div>

  const cls = `dashboard-app dashboard-${user.role}`
  return (
    <div className={cls}>
      <Sidebar
        user={user}
        active={active}
        setActive={setActive}
        onLogout={async () => { await logoutUser(); window.location.href = '/login' }}
      />
      <main className="dashboard-main">
        <header className="dashboard-topbar">
          <div><span>{roleLabel(user.role)} account</span><strong>{user.email}</strong></div>
          <a href="/">Public website</a>
        </header>
        <div className="dashboard-content">
          {error ? (
            <p className="form-error">{error}</p>
          ) : user.role === 'agent' ? (
            <OwnerWorkspace user={user} active={active} />
          ) : user.role === 'admin' ? (
            <Admin active={active} />
          ) : (
            <Customer user={user} active={active} />
          )}
        </div>
      </main>
    </div>
  )
}
