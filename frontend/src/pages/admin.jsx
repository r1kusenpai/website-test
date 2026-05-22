import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useAuth } from '../context/ZyntheraContext';
import '../css/admin.css';

const SUPABASE_URL      = 'https://npxcaehhdhgajcwfcanh.supabase.co';
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im5weGNhZWhoZGhnYWpjd2ZjYW5oIiwicm9sZSI6ImFub24iLCJpYXQiOjE3Nzg1MDc5NTksImV4cCI6MjA5NDA4Mzk1OX0.Gi0I2miIkcHltmFO3wXw7kC6TzzKOzgHcKL_HNaYLL4';

const sbFetch = (path) =>
    fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
        headers: {
            apikey: SUPABASE_ANON_KEY,
            Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
            'Content-Type': 'application/json',
        },
    }).then(r => r.json());

const sbDelete = (table, id) =>
    fetch(`${SUPABASE_URL}/rest/v1/${table}?id=eq.${id}`, {
        method: 'DELETE',
        headers: {
            apikey: SUPABASE_ANON_KEY,
            Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
        },
    });

const sbUpdate = (table, id, body) =>
    fetch(`${SUPABASE_URL}/rest/v1/${table}?id=eq.${id}`, {
        method: 'PATCH',
        headers: {
            apikey: SUPABASE_ANON_KEY,
            Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
            'Content-Type': 'application/json',
            Prefer: 'return=representation',
        },
        body: JSON.stringify(body),
    }).then(r => r.json());

// ── FIXED: returns { data, error } so callers can check both ─────────────────
const sbInsert = async (table, body) => {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/${table}`, {
        method: 'POST',
        headers: {
            apikey: SUPABASE_ANON_KEY,
            Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
            'Content-Type': 'application/json',
            Prefer: 'return=representation',
        },
        body: JSON.stringify(body),
    });
    const json = await res.json();
    if (!res.ok) {
        return { data: null, error: json };
    }
    return { data: json, error: null };
};

// ── ID generation: matches the pattern in the DB (admin=1xxxxx, therapist=2xxxxx, patient=3xxxxx)
// Fetches ALL profiles for that role, finds the max ID, and returns max+1.
// Falls back to the base seed if no users of that role exist yet.
const ROLE_BASE = { admin: 101010, therapist: 202020, patient: 303030 };

const nextIdForRole = async (role) => {
    const base = ROLE_BASE[role] ?? 100000;
    try {
        const res = await fetch(
            `${SUPABASE_URL}/rest/v1/profiles?role=eq.${role}&select=id&order=id.desc&limit=1`,
            {
                headers: {
                    apikey: SUPABASE_ANON_KEY,
                    Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
                },
            }
        );
        const rows = await res.json();
        if (Array.isArray(rows) && rows.length > 0) {
            const maxId = parseInt(rows[0].id, 10);
            return isNaN(maxId) ? base + 1 : maxId + 1;
        }
        return base + 1; // first user of this role
    } catch {
        return base + 1;
    }
};

function ProgressBar({ value, color }) {
    return (
        <div className="adm-progress-track">
            <div className="adm-progress-fill" style={{ width: `${value}%`, background: color }} />
        </div>
    );
}

const AVATAR_COLORS = ['#8b5cf6','#3b82f6','#10b981','#f59e0b','#ef4444','#ec4899','#14b8a6','#6366f1'];
const getColor = (str) => AVATAR_COLORS[(str || '').charCodeAt(0) % AVATAR_COLORS.length];

const shortId = (id) => {
    if (id === null || id === undefined) return '—';
    return String(id).substring(0, 8);
};

export default function Admin() {
    const { user, logout } = useAuth();
    const [activeTab, setActiveTab] = useState('dashboard');
    const [search, setSearch] = useState('');

    // ── notification panel ────────────────────────────────────────────────────
    const [showNotifPanel, setShowNotifPanel] = useState(false);
    const notifRef = useRef(null);

    // ── user dropdown ─────────────────────────────────────────────────────────
    const [showUserMenu, setShowUserMenu] = useState(false);
    const userMenuRef = useRef(null);

    // ── data states ───────────────────────────────────────────────────────────
    const [allUsers, setAllUsers]         = useState([]);
    const [payments, setPayments]         = useState([]);
    const [sessions, setSessions]         = useState([]);
    const [appointments, setAppointments] = useState([]);
    const [assignments, setAssignments]   = useState([]);
    const [programs, setPrograms]         = useState([]);
    const [progressRecords, setProgressRecords] = useState([]);
    const [loading, setLoading]           = useState(true);

    // ── users tab ─────────────────────────────────────────────────────────────
    const [userTab, setUserTab]           = useState('patient');
    const [userSearch, setUserSearch]     = useState('');
    const [showAddModal, setShowAddModal] = useState(false);
    const [editUser, setEditUser]         = useState(null);
    const [addForm, setAddForm]           = useState({ fname: '', email: '', password: '', role: 'patient' });
    const [assignedTherapistId, setAssignedTherapistId] = useState('');
    const [formError, setFormError]       = useState('');
    const [formSaving, setFormSaving]     = useState(false);

    // ── payments tab ──────────────────────────────────────────────────────────
    const [paySearch, setPaySearch]       = useState('');

    const initials    = user?.userName?.split(' ').map(n => n[0]).join('').toUpperCase().substring(0, 2) || 'SA';
    const displayName = user?.userName || 'System Administrator';

    // ── Fetch all data ────────────────────────────────────────────────────────
    const fetchAll = async () => {
        setLoading(true);
        try {
            const [users, pays, sess, appts, assigns, progs, prog] = await Promise.all([
                sbFetch('profiles?select=*&order=date_created.desc'),
                sbFetch('payments?select=*&order=created_at.desc'),
                sbFetch('session_logs?select=*'),
                sbFetch('appointments?select=*'),
                sbFetch('patient_therapist_assignments?select=*'),
                sbFetch('programs?select=*'),
                sbFetch('progress?select=*'),
            ]);
            setAllUsers(Array.isArray(users) ? users : []);
            setPayments(Array.isArray(pays)  ? pays  : []);
            setSessions(Array.isArray(sess)  ? sess  : []);
            setAppointments(Array.isArray(appts) ? appts : []);
            setAssignments(Array.isArray(assigns) ? assigns : []);
            setPrograms(Array.isArray(progs) ? progs : []);
            setProgressRecords(Array.isArray(prog) ? prog : []);
        } catch (e) {
            console.error(e);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => { fetchAll(); }, []);

    // ── derived counts ────────────────────────────────────────────────────────
    const patients   = allUsers.filter(u => u.role === 'patient');
    const therapists = allUsers.filter(u => u.role === 'therapist');

    const totalRevenue  = payments.filter(p => p.status === 'paid' || p.status === 'partially_paid').reduce((s, p) => s + (parseFloat(p.amount) || 0), 0);
    const pendingPays   = payments.filter(p => p.status === 'unpaid').reduce((s, p) => s + (parseFloat(p.amount) || 0), 0);
    const completedPays = payments.filter(p => p.status === 'paid' || p.status === 'partially_paid').length;
    const avgTx         = completedPays > 0 ? totalRevenue / completedPays : 0;

    const completedSessions = sessions.filter(s => s.status === 'completed').length;
    const completedAppts    = appointments.filter(a => a.status === 'completed').length;
    const apptRate          = appointments.length > 0 ? Math.round((completedAppts / appointments.length) * 100) : 0;
    const payRate           = payments.length > 0 ? Math.round((completedPays / payments.length) * 100) : 0;

    // Exercise rate: based on progress table (status=true = fully completed exercise)
    const totalProgressEntries    = progressRecords.length;
    const completedProgressEntries = progressRecords.filter(p => p.status === true).length;
    const exerciseRate = totalProgressEntries > 0
        ? Math.round((completedProgressEntries / totalProgressEntries) * 100)
        : 0;

    // ── analytics ─────────────────────────────────────────────────────────────
    // Use progress table for pain avg (only completed entries have meaningful pain_level)
    const completedProgWithPain = progressRecords.filter(p => p.status === true);
    const avgPain = completedProgWithPain.length > 0
        ? (completedProgWithPain.reduce((s, x) => s + (parseFloat(x.pain_level) || 0), 0) / completedProgWithPain.length).toFixed(1)
        : '0.0';

    const last7 = Array.from({ length: 7 }, (_, i) => {
        const d = new Date(); d.setDate(d.getDate() - (6 - i));
        const key = d.toISOString().slice(5, 10);
        // Use progress table: count fully completed exercises per day
        const count = progressRecords.filter(p =>
            p.status === true && p.date_submitted?.slice(5, 10) === key
        ).length;
        return { label: key, count };
    });

    const painDist = Array.from({ length: 11 }, (_, i) => ({
        level: i,
        // Only completed progress records carry meaningful pain_level
        count: progressRecords.filter(p =>
            p.status === true && Math.round(parseFloat(p.pain_level)) === i
        ).length,
    }));
    const maxPainCount    = Math.max(...painDist.map(p => p.count), 1);
    const maxSessionCount = Math.max(...last7.map(d => d.count), 1);

    const leaderboard = patients.map(p => ({
        ...p,
        // Count fully completed exercises from progress table for this patient
        sessionCount: progressRecords.filter(pr =>
            String(pr.patient_id) === String(p.id) && pr.status === true
        ).length,
    })).sort((a, b) => b.sessionCount - a.sessionCount).slice(0, 5);

    // ── nav ───────────────────────────────────────────────────────────────────
    const navItems = [
        { key: 'dashboard', icon: 'fas fa-th-large',   label: 'Dashboard'       },
        { key: 'users',     icon: 'fas fa-users',       label: 'User Management' },
        { key: 'analytics', icon: 'fas fa-chart-bar',   label: 'Analytics'       },
        { key: 'payments',  icon: 'fas fa-credit-card', label: 'Payments'        },
    ];
    const tabLabel = { dashboard: 'Dashboard', users: 'Users', analytics: 'Analytics', payments: 'Payments' };

    // ── user CRUD ─────────────────────────────────────────────────────────────
    const handleDeleteUser = async (id) => {
        if (!window.confirm('Delete this user?')) return;
        await sbDelete('profiles', id);
        setAllUsers(prev => prev.filter(u => u.id !== id));
    };

    const handleSaveUser = async () => {
        setFormError('');

        // Validation
        if (!addForm.fname.trim()) { setFormError('Full name is required.'); return; }
        if (!addForm.email.trim()) { setFormError('Email is required.'); return; }
        if (!editUser && !addForm.password.trim()) { setFormError('Password is required.'); return; }

        setFormSaving(true);

        try {
            if (editUser) {
                // ── EDIT existing user ────────────────────────────────────────
                const updated = await sbUpdate('profiles', editUser.id, {
                    fname: addForm.fname.trim(),
                    email: addForm.email.trim(),
                    role:  addForm.role,
                });
                setAllUsers(prev => prev.map(u => u.id === editUser.id ? { ...u, ...updated[0] } : u));

                // Handle therapist assignment
                if (addForm.role === 'patient') {
                    const existing = assignments.find(a => a.patient_id === editUser.id);
                    if (assignedTherapistId) {
                        if (existing) {
                            await sbUpdate('patient_therapist_assignments', existing.id, {
                                therapist_id: assignedTherapistId,
                                status: 'active',
                            });
                            setAssignments(prev => prev.map(a =>
                                a.id === existing.id
                                    ? { ...a, therapist_id: assignedTherapistId, status: 'active' }
                                    : a
                            ));
                        } else {
                            const { data: created, error } = await sbInsert('patient_therapist_assignments', {
                                patient_id:   editUser.id,
                                therapist_id: assignedTherapistId,
                                status:       'active',
                            });
                            if (created && created[0]) {
                                setAssignments(prev => [...prev, created[0]]);
                            }
                        }
                    } else if (existing) {
                        await sbDelete('patient_therapist_assignments', existing.id);
                        setAssignments(prev => prev.filter(a => a.id !== existing.id));
                    }
                }

                closeModal();

            } else {
                // ── CREATE new user ───────────────────────────────────────────
                // Generate next sequential ID matching the role pattern:
                // admin=1xxxxx, therapist=2xxxxx, patient=3xxxxx
                const newId = await nextIdForRole(addForm.role);

                const { data: created, error } = await sbInsert('profiles', {
                    id:       newId,
                    fname:    addForm.fname.trim(),
                    email:    addForm.email.trim(),
                    password: addForm.password.trim(),
                    role:     addForm.role,
                });

                if (error) {
                    // Surface the Supabase error message to the user
                    console.error('[Add User] Supabase error:', error);
                    const msg = error.message || error.details || 'Failed to create user. The email may already be in use.';
                    setFormError(msg);
                    return;
                }

                if (!created || !Array.isArray(created) || !created[0]) {
                    setFormError('User was not created. Please check your inputs and try again.');
                    return;
                }

                console.log('[Add User] Created:', created[0]);
                setAllUsers(prev => [created[0], ...prev]);
                closeModal();
            }
        } catch (e) {
            console.error('[handleSaveUser] Unexpected error:', e);
            setFormError('An unexpected error occurred. Please try again.');
        } finally {
            setFormSaving(false);
        }
    };

    const closeModal = () => {
        setShowAddModal(false);
        setEditUser(null);
        setAssignedTherapistId('');
        setAddForm({ fname: '', email: '', password: '', role: 'patient' });
        setFormError('');
    };

    const openEdit = (u) => {
        setEditUser(u);
        setAddForm({ fname: u.fname || '', email: u.email, password: '••••••', role: u.role });
        const existing = assignments.find(a => a.patient_id === u.id);
        setAssignedTherapistId(existing?.therapist_id || '');
        setFormError('');
        setShowAddModal(true);
    };

    const openAdd = () => {
        setEditUser(null);
        setAddForm({ fname: '', email: '', password: '', role: 'patient' });
        setAssignedTherapistId('');
        setFormError('');
        setShowAddModal(true);
    };

    // filtered lists
    const filteredUsers = (userTab === 'patient' ? patients : therapists)
        .filter(u => !userSearch ||
            u.fname?.toLowerCase().includes(userSearch.toLowerCase()) ||
            u.email?.toLowerCase().includes(userSearch.toLowerCase())
        );

    // ── Compute effective status: if due_date has passed and still pending → overdue
    const today = new Date().toISOString().slice(0, 10);
    const effectiveStatus = (p) => {
        if (p.status === 'paid' || p.status === 'partially_paid') return 'completed';
        if (p.status === 'cancelled' || p.status === 'refunded') return 'cancelled';
        // Check due today FIRST (more specific than overdue)
        if (p.due_date && p.due_date === today) return 'due today';
        // Past due date and not paid
        if (p.due_date && p.due_date < today) return 'overdue';
        return 'pending'; // unpaid and not yet due
    };

    const filteredPayments = payments.filter(p => {
        if (!paySearch) return true;
        const q = paySearch.toLowerCase();
        const patName  = allUsers.find(u => String(u.id) === String(p.patient_id))?.fname?.toLowerCase() || '';
        const therName = allUsers.find(u => String(u.id) === String(p.therapist_id))?.fname?.toLowerCase() || '';
        const inv      = (p.invoice_id || p.invoice_number || '').toLowerCase();
        return patName.includes(q) || therName.includes(q) || inv.includes(q);
    });

    const rankEmoji = ['🥇','🥈','🥉','🎖️','🎖️'];

    // ── Notification items ────────────────────────────────────────────────────
    // 1. Upcoming appointments (today + next 3 days, not cancelled/completed)
    const notifAppts = appointments
        .filter(a => {
            const d = a.appointment_date;
            const diff = Math.ceil((new Date(d) - new Date(today)) / 86400000);
            return diff >= 0 && diff <= 3 && a.status !== 'cancelled' && a.status !== 'completed';
        })
        .slice(0, 5)
        .map(a => {
            const patName = allUsers.find(u => String(u.id) === String(a.patient_id))?.fname || 'Patient';
            const therName = allUsers.find(u => String(u.id) === String(a.therapist_id))?.fname || 'Therapist';
            const diff = Math.ceil((new Date(a.appointment_date) - new Date(today)) / 86400000);
            const when = diff === 0 ? 'Today' : diff === 1 ? 'Tomorrow' : `In ${diff} days`;
            const [yr, mo, dy] = a.appointment_date.split('-');
            const monthNames = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
            const fmtDate = `${monthNames[parseInt(mo,10)-1]} ${parseInt(dy,10)}, ${yr}`;
            const time = a.appointment_time?.slice(0,5) || '—';
            const [h, m] = time !== '—' ? time.split(':').map(Number) : [0, 0];
            const period = h >= 12 ? 'PM' : 'AM';
            const h12 = h % 12 || 12;
            const fmtTime = time !== '—' ? `${h12}:${String(m).padStart(2,'0')} ${period}` : '—';
            return {
                id: `appt-${a.id}`,
                type: 'appointment',
                icon: 'fas fa-calendar-check',
                color: '#3b82f6',
                bg: '#dbeafe',
                title: `Appointment: ${patName}`,
                sub: `with ${therName} · ${when}, ${fmtDate} at ${fmtTime}`,
                sortDate: new Date(`${a.appointment_date}T${a.appointment_time || '00:00:00'}`),
            };
        });

    // 2. Overdue & due-today payments
    const notifPayments = payments
        .filter(p => {
            const s = effectiveStatus(p);
            return s === 'overdue' || s === 'due today';
        })
        .slice(0, 5)
        .map(p => {
            const patName = allUsers.find(u => String(u.id) === String(p.patient_id))?.fname || 'Patient';
            const s = effectiveStatus(p);
            const [yr, mo, dy] = (p.due_date || today).split('-');
            const monthNames = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
            const fmtDue = p.due_date ? `${monthNames[parseInt(mo,10)-1]} ${parseInt(dy,10)}, ${yr}` : '—';
            return {
                id: `pay-${p.id}`,
                type: 'payment',
                icon: s === 'overdue' ? 'fas fa-exclamation-circle' : 'fas fa-clock',
                color: s === 'overdue' ? '#dc2626' : '#d97706',
                bg: s === 'overdue' ? '#fee2e2' : '#fef3c7',
                title: `${s === 'overdue' ? 'Overdue' : 'Due Today'}: ₱${parseFloat(p.amount).toFixed(2)}`,
                sub: `${patName} · Due ${fmtDue}`,
                sortDate: new Date(p.due_date || today),
            };
        });

    const allNotifs = [...notifPayments, ...notifAppts]
        .sort((a, b) => (b.sortDate || 0) - (a.sortDate || 0));
    const unreadCount = allNotifs.length;

    // Close panel when clicking outside
    useEffect(() => {
        const handler = (e) => {
            if (notifRef.current && !notifRef.current.contains(e.target)) {
                setShowNotifPanel(false);
            }
            if (userMenuRef.current && !userMenuRef.current.contains(e.target)) {
                setShowUserMenu(false);
            }
        };
        document.addEventListener('mousedown', handler);
        return () => document.removeEventListener('mousedown', handler);
    }, []);

    const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
    const [darkMode, setDarkMode] = useState(false);

    // ─────────────────────────────────────────────────────────────────────────
    return (
        <div className={`adm-root${sidebarCollapsed ? ' adm-sidebar-collapsed' : ''}${darkMode ? ' adm-dark-mode' : ''}`}>

            {/* ══════════════════ SIDEBAR */}
            <nav className={`adm-sidebar${sidebarCollapsed ? ' collapsed' : ''}`}>
                <div className="adm-logo">
                    <div className="adm-logo-icon"><i className="fas fa-wave-square"></i></div>
                    {!sidebarCollapsed && (
                        <div>
                            <h2>ZYNTHERA</h2>
                            <span>Rehab Management</span>
                        </div>
                    )}
                </div>

                <button
                    className="adm-sidebar-toggle"
                    onClick={() => setSidebarCollapsed(v => !v)}
                    aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
                    title={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
                >
                    <i className={`fas fa-chevron-${sidebarCollapsed ? 'right' : 'left'}`}></i>
                </button>

                <ul className="adm-nav">
                    {navItems.map(({ key, icon, label }) => (
                        <li key={key}
                            className={activeTab === key ? 'active' : ''}
                            onClick={() => setActiveTab(key)}
                            title={sidebarCollapsed ? label : undefined}
                        >
                            <i className={icon}></i>
                            {!sidebarCollapsed && label}
                            {activeTab === key && <span className="adm-nav-dot" />}
                        </li>
                    ))}
                </ul>

                <div className="adm-sidebar-footer">
                    <button
                        className="adm-theme-btn"
                        onClick={() => setDarkMode(v => !v)}
                        title={darkMode ? 'Switch to light mode' : 'Switch to dark mode'}
                        aria-pressed={darkMode}
                    >
                        <i className={`fas fa-${darkMode ? 'sun' : 'moon'}`}></i>
                        {!sidebarCollapsed && <span>{darkMode ? 'Light Mode' : 'Dark Mode'}</span>}
                    </button>
                    <button className="adm-about-btn" title="About Us">
                        <i className="fas fa-info-circle"></i>
                        {!sidebarCollapsed && <span>About Us</span>}
                    </button>
                    <button className="adm-logout-btn" onClick={logout} title="Sign Out">
                        <i className="fas fa-sign-out-alt"></i>
                        {!sidebarCollapsed && <span>Sign Out</span>}
                    </button>
                </div>
            </nav>

            {/* ══════════════════ MAIN */}
            <main className="adm-main">

                {/* ── TOPBAR ── */}
                <header className="adm-topbar">
                    <h1 className="adm-topbar-title">{tabLabel[activeTab]}</h1>
                    <div className="adm-topbar-right">
                        <div className="adm-search">
                            <i className="fas fa-search adm-search-icon"></i>
                            <input type="text" placeholder="Search..." value={search} onChange={e => setSearch(e.target.value)} />
                        </div>
                        {/* ── NOTIFICATION BELL ── */}
                        <div className="adm-notif-wrap" ref={notifRef}>
                            <button
                                className="adm-icon-btn"
                                aria-label="Notifications"
                                onClick={() => setShowNotifPanel(v => !v)}
                            >
                                <i className="fas fa-bell"></i>
                                {unreadCount > 0 && (
                                    <span className="adm-notif-badge">{unreadCount > 9 ? '9+' : unreadCount}</span>
                                )}
                            </button>

                            {showNotifPanel && (
                                <div className="adm-notif-panel">
                                    <div className="adm-notif-panel-header">
                                        <span><i className="fas fa-bell"></i> Notifications</span>
                                        {unreadCount > 0 && (
                                            <span className="adm-notif-count-badge">{unreadCount} new</span>
                                        )}
                                    </div>

                                    {allNotifs.length === 0 ? (
                                        <div className="adm-notif-empty">
                                            <i className="fas fa-check-circle"></i>
                                            <p>All caught up!</p>
                                        </div>
                                    ) : (
                                        <ul className="adm-notif-list">
                                            {allNotifs.map(n => (
                                                <li key={n.id} className="adm-notif-item">
                                                    <div className="adm-notif-icon" style={{ background: n.bg, color: n.color }}>
                                                        <i className={n.icon}></i>
                                                    </div>
                                                    <div className="adm-notif-text">
                                                        <strong>{n.title}</strong>
                                                        <span>{n.sub}</span>
                                                    </div>
                                                </li>
                                            ))}
                                        </ul>
                                    )}

                                    <div className="adm-notif-panel-footer">
                                        <button onClick={() => { setActiveTab('payments'); setShowNotifPanel(false); }}>
                                            <i className="fas fa-credit-card"></i> View Payments
                                        </button>
                                        <button onClick={() => { setActiveTab('dashboard'); setShowNotifPanel(false); }}>
                                            <i className="fas fa-th-large"></i> Dashboard
                                        </button>
                                    </div>
                                </div>
                            )}
                        </div>
                        <button className="adm-icon-btn" aria-label="Settings">
                            <i className="fas fa-cog"></i>
                        </button>
                        <div className="adm-topbar-user" ref={userMenuRef}>
                            <button
                                className="adm-topbar-user-btn"
                                onClick={() => setShowUserMenu(v => !v)}
                                aria-label="Account menu"
                            >
                                <div className="adm-topbar-user-text">
                                    <strong>{displayName}</strong>
                                    <span>Admin</span>
                                </div>
                                <div className="adm-topbar-avatar">{initials}</div>
                            </button>

                            {showUserMenu && (
                                <div className="adm-user-dropdown">
                                    <div className="adm-user-dropdown-header">
                                        <div className="adm-user-dropdown-avatar">{initials}</div>
                                        <div>
                                            <strong>{displayName}</strong>
                                            <span>Administrator</span>
                                        </div>
                                    </div>
                                    <div className="adm-user-dropdown-body">
                                        <div className="adm-user-dropdown-row">
                                            <i className="fas fa-envelope"></i>
                                            <span>{user?.email || '—'}</span>
                                        </div>
                                        <div className="adm-user-dropdown-row">
                                            <i className="fas fa-id-badge"></i>
                                            <span>ID: {shortId(user?.id)}</span>
                                        </div>
                                        <div className="adm-user-dropdown-row">
                                            <i className="fas fa-shield-alt"></i>
                                            <span>Role: Admin</span>
                                        </div>
                                    </div>
                                    <div className="adm-user-dropdown-footer">
                                        <button className="adm-user-dropdown-logout" onClick={logout}>
                                            <i className="fas fa-sign-out-alt"></i> Sign Out
                                        </button>
                                    </div>
                                </div>
                            )}
                        </div>
                    </div>
                </header>

                {/* ════════════════════════ DASHBOARD */}
                {activeTab === 'dashboard' && (
                    <section className="adm-content">
                        <div className="adm-stats-grid">
                            {[
                                { label: 'Total Patients',    val: patients.length,               icon: 'fas fa-user-friends', color: '#3b82f6', sub: 'registered patients' },
                                { label: 'Active Therapists', val: therapists.length,             icon: 'fas fa-wave-square',  color: '#10b981', sub: 'active therapists'   },
                                { label: 'Active Programs',   val: programs.length,               icon: 'far fa-file-alt',     color: '#8b5cf6', sub: `${programs.length} total program${programs.length !== 1 ? 's' : ''}` },
                                { label: 'Total Revenue',     val: `₱${totalRevenue.toFixed(2)}`, icon: 'fas fa-dollar-sign',  color: '#10b981', sub: 'from payments'       },
                            ].map(c => (
                                <div className="adm-stat-card" key={c.label}>
                                    <div className="adm-stat-top">
                                        <span>{c.label}</span>
                                        <i className={c.icon} style={{ color: c.color }}></i>
                                    </div>
                                    <h2>{c.val}</h2>
                                    <p className="adm-stat-sub" style={{ color: '#10b981' }}>↑ {c.sub}</p>
                                </div>
                            ))}
                        </div>

                        <div className="adm-charts-row">
                            <div className="adm-chart-card adm-chart-wide">
                                <div className="adm-chart-header">
                                    <h3>User Overview</h3>
                                    <p>Patients vs Therapists</p>
                                </div>
                                <div className="adm-bar-chart">
                                    <div className="adm-bar-y-axis">
                                        {[5,4,3,2,1,0].map(n => <span key={n}>{n}</span>)}
                                    </div>
                                    <div className="adm-bars-area">
                                        <div className="adm-bar-col">
                                            <div className="adm-bar adm-bar-blue" style={{ height: `${Math.min((patients.length / 5) * 100, 100)}%` }}></div>
                                            <span>Patients</span>
                                        </div>
                                        <div className="adm-bar-col">
                                            <div className="adm-bar adm-bar-green" style={{ height: `${Math.min((therapists.length / 5) * 100, 100)}%` }}></div>
                                            <span>Therapists</span>
                                        </div>
                                    </div>
                                </div>
                            </div>

                            <div className="adm-chart-card">
                                <div className="adm-chart-header">
                                    <h3>Revenue Summary</h3>
                                    <p>Paid vs Pending</p>
                                </div>
                                <div className="adm-bar-chart">
                                    <div className="adm-bar-y-axis">
                                        {['1.0','0.8','0.6','0.4','0.2','0'].map(n => <span key={n}>{n}</span>)}
                                    </div>
                                    <div className="adm-bars-area">
                                        <div className="adm-bar-col">
                                            <div className="adm-bar adm-bar-blue" style={{ height: `${Math.min(payRate, 100)}%` }}></div>
                                            <span>Paid</span>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        </div>

                        <div className="adm-bottom-row">
                            <div className="adm-chart-card">
                                <div className="adm-chart-header">
                                    <h3>Payment Status</h3>
                                    <p>Breakdown by status</p>
                                </div>
                                <div className="adm-donut-placeholder">
                                    <svg viewBox="0 0 120 120" className="adm-donut-svg">
                                        <circle cx="60" cy="60" r="46" fill="none" stroke="#e2e8f0" strokeWidth="18"/>
                                        <circle cx="60" cy="60" r="46" fill="none" stroke="#10b981" strokeWidth="18"
                                            strokeDasharray={`${payRate * 2.89} ${289 - payRate * 2.89}`}
                                            strokeDashoffset="72" strokeLinecap="round"/>
                                    </svg>
                                    <div className="adm-donut-legend">
                                        <span><em className="dot-green"></em>Paid</span>
                                        <span><em className="dot-orange"></em>Pending</span>
                                        <span><em className="dot-red"></em>Cancelled</span>
                                    </div>
                                </div>
                            </div>

                            <div className="adm-chart-card">
                                <div className="adm-chart-header">
                                    <h3>System Statistics</h3>
                                    <p>Key performance indicators</p>
                                </div>
                                <div className="adm-kpi-list">
                                    <div className="adm-kpi-item">
                                        <div className="adm-kpi-label"><span>Exercise Completion Rate</span><strong>{exerciseRate}%</strong></div>
                                        <ProgressBar value={exerciseRate} color="#10b981" />
                                    </div>
                                    <div className="adm-kpi-item">
                                        <div className="adm-kpi-label"><span>Appointment Completion Rate</span><strong>{apptRate}%</strong></div>
                                        <ProgressBar value={apptRate} color="#3b82f6" />
                                    </div>
                                    <div className="adm-kpi-item">
                                        <div className="adm-kpi-label"><span>Payment Success Rate</span><strong>{payRate}%</strong></div>
                                        <ProgressBar value={payRate} color="#8b5cf6" />
                                    </div>
                                </div>
                                <div className="adm-stats-list">
                                    <div className="adm-stats-row"><span>Total Sessions Completed</span><strong>{completedSessions}</strong></div>
                                    <div className="adm-stats-row"><span>Total Appointments</span><strong>{appointments.length}</strong></div>
                                    <div className="adm-stats-row"><span>Avg Pain Level</span><strong>{avgPain}/10</strong></div>
                                </div>
                            </div>
                        </div>
                    </section>
                )}

                {/* ════════════════════════ USERS */}
                {activeTab === 'users' && (
                    <section className="adm-content">
                        <div className="um-summary-grid">
                            <div className="um-summary-card">
                                <div className="um-summary-top">
                                    <span>Total Patients</span>
                                    <i className="fas fa-user-plus" style={{ color: '#3b82f6' }}></i>
                                </div>
                                <h2>{patients.length}</h2>
                                <p>registered patients</p>
                            </div>
                            <div className="um-summary-card">
                                <div className="um-summary-top">
                                    <span>Total Therapists</span>
                                    <i className="fas fa-list-alt" style={{ color: '#10b981' }}></i>
                                </div>
                                <h2>{therapists.length}</h2>
                                <p>active therapists</p>
                            </div>
                        </div>

                        <div className="um-toolbar">
                            <div className="um-search-wrap">
                                <i className="fas fa-search um-search-icon"></i>
                                <input className="um-search" type="text" placeholder="Search users by name or email..."
                                    value={userSearch} onChange={e => setUserSearch(e.target.value)} />
                            </div>
                            <button className="um-add-btn" onClick={openAdd}>
                                <i className="fas fa-user-plus"></i> Add User
                            </button>
                        </div>

                        <div className="um-card">
                            <div className="um-tabs">
                                <button className={`um-tab ${userTab === 'patient' ? 'active' : ''}`} onClick={() => setUserTab('patient')}>
                                    Patients ({patients.length})
                                </button>
                                <button className={`um-tab ${userTab === 'therapist' ? 'active' : ''}`} onClick={() => setUserTab('therapist')}>
                                    Therapists ({therapists.length})
                                </button>
                            </div>

                            <table className="um-table">
                                <thead>
                                    <tr>
                                        <th>NAME</th>
                                        <th>EMAIL</th>
                                        <th>ROLE</th>
                                        <th>STATUS</th>
                                        <th className="col-actions">ACTIONS</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {filteredUsers.length === 0 && (
                                        <tr><td colSpan={5} className="um-empty">No users found.</td></tr>
                                    )}
                                    {filteredUsers.map(u => (
                                        <tr key={u.id}>
                                            <td>
                                                <div className="um-name-cell">
                                                    <div className="um-avatar" style={{ background: getColor(u.fname) }}>
                                                        {(u.fname||'?').split(' ').map(n=>n[0]).join('').toUpperCase().substring(0,2)}
                                                    </div>
                                                    <span>{u.fname || 'Unknown'}</span>
                                                </div>
                                            </td>
                                            <td className="um-email">{u.email}</td>
                                            <td>
                                                <span className="um-role-badge">{u.role}</span>
                                            </td>
                                            <td><span className="um-status-badge">Active</span></td>
                                            <td className="col-actions">
                                                <button className="um-btn-edit" onClick={() => openEdit(u)}>Edit</button>
                                                <button className="um-btn-del" onClick={() => handleDeleteUser(u.id)}>Delete</button>
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>

                        <div className="um-activity-card">
                            <h3>Recent User Activity</h3>
                            <p className="um-activity-sub">Latest registrations from the database</p>
                            <ul className="um-activity-list">
                                {allUsers.slice(0, 8).map(u => (
                                    <li key={u.id} className="um-activity-item">
                                        <div className="um-avatar" style={{ background: getColor(u.fname) }}>
                                            {(u.fname||'?').split(' ').map(n=>n[0]).join('').toUpperCase().substring(0,2)}
                                        </div>
                                        <div className="um-activity-info">
                                            <strong>{u.fname || 'Unknown'}</strong>
                                            <span>{u.email} · {u.role}</span>
                                        </div>
                                    </li>
                                ))}
                            </ul>
                        </div>
                    </section>
                )}

                {/* ════════════════════════ ANALYTICS */}
                {activeTab === 'analytics' && (
                    <section className="adm-content">
                        <div className="adm-stats-grid">
                            {[
                                { label: 'Avg. Completion Rate', val: `${exerciseRate}%`, icon: 'fas fa-bullseye',    color: '#3b82f6', sub: '' },
                                { label: 'Total Users',          val: patients.length + therapists.length, icon: 'fas fa-users', color: '#10b981', sub: 'patients + therapists' },
                                { label: 'Sessions Completed',   val: completedProgressEntries, icon: 'fas fa-wave-square', color: '#10b981', sub: '' },
                                { label: 'Avg Pain Level',       val: `${avgPain}/10`,   icon: 'fas fa-star',        color: '#f59e0b', sub: '' },
                            ].map(c => (
                                <div className="adm-stat-card" key={c.label}>
                                    <div className="adm-stat-top">
                                        <span>{c.label}</span>
                                        <i className={c.icon} style={{ color: c.color }}></i>
                                    </div>
                                    <h2>{c.val}</h2>
                                    {c.sub && <p className="adm-stat-sub" style={{ color: '#94a3b8' }}>{c.sub}</p>}
                                </div>
                            ))}
                        </div>

                        <div className="adm-charts-row">
                            <div className="adm-chart-card adm-chart-wide">
                                <div className="adm-chart-header">
                                    <h3>Session Completion Trend</h3>
                                    <p>Weekly completed sessions</p>
                                </div>
                                <div className="an-svg-wrap">
                                    <svg viewBox="0 0 560 180" className="an-svg">
                                        {[0,1,2,3,4].map(i => (
                                            <line key={i} x1="40" y1={20 + i * 35} x2="550" y2={20 + i * 35} stroke="#e2e8f0" strokeWidth="1"/>
                                        ))}
                                        {[maxSessionCount, Math.round(maxSessionCount*0.75), Math.round(maxSessionCount*0.5), Math.round(maxSessionCount*0.25), 0].map((v,i) => (
                                            <text key={i} x="30" y={25 + i * 35} fontSize="10" fill="#94a3b8" textAnchor="end">{v}</text>
                                        ))}
                                        <polyline
                                            fill="none" stroke="#3b82f6" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"
                                            points={last7.map((d, i) => {
                                                const x = 50 + i * 75;
                                                const y = 160 - (d.count / maxSessionCount) * 140;
                                                return `${x},${y}`;
                                            }).join(' ')}
                                        />
                                        {last7.map((d, i) => {
                                            const x = 50 + i * 75;
                                            const y = 160 - (d.count / maxSessionCount) * 140;
                                            return (
                                                <g key={i}>
                                                    <circle cx={x} cy={y} r="4" fill="white" stroke="#3b82f6" strokeWidth="2"/>
                                                    <text x={x} y="178" fontSize="9" fill="#94a3b8" textAnchor="middle">{d.label}</text>
                                                </g>
                                            );
                                        })}
                                    </svg>
                                </div>
                            </div>

                            <div className="adm-chart-card">
                                <div className="adm-chart-header">
                                    <h3>Pain Level Distribution</h3>
                                    <p>Patient pain levels recorded</p>
                                </div>
                                <div className="an-svg-wrap">
                                    <svg viewBox="0 0 280 180" className="an-svg">
                                        {[0,1,2,3,4].map(i => (
                                            <line key={i} x1="30" y1={10 + i * 35} x2="270" y2={10 + i * 35} stroke="#e2e8f0" strokeWidth="1"/>
                                        ))}
                                        {[maxPainCount, Math.round(maxPainCount*0.75), Math.round(maxPainCount*0.5), Math.round(maxPainCount*0.25), 0].map((v,i) => (
                                            <text key={i} x="25" y={15 + i*35} fontSize="9" fill="#94a3b8" textAnchor="end">{v}</text>
                                        ))}
                                        {painDist.map((p, i) => {
                                            const barH = (p.count / maxPainCount) * 140;
                                            const x = 33 + i * 21;
                                            return (
                                                <g key={i}>
                                                    <rect x={x} y={150 - barH} width="14" height={barH} fill="#10b981" rx="2"/>
                                                    <text x={x + 7} y="168" fontSize="8" fill="#94a3b8" textAnchor="middle">{p.level}</text>
                                                </g>
                                            );
                                        })}
                                    </svg>
                                </div>
                            </div>
                        </div>

                        <div className="adm-chart-card" style={{ marginTop: '1.25rem' }}>
                            <div className="adm-chart-header">
                                <h3>Patient Progress Leaderboard</h3>
                                <p>Top patients by completed sessions</p>
                            </div>
                            <div className="an-leaderboard">
                                {leaderboard.length === 0 && <p style={{ color: '#94a3b8', padding: '1rem 0' }}>No session data yet.</p>}
                                {leaderboard.map((p, i) => (
                                    <div key={p.id} className="an-lb-row">
                                        <span className="an-lb-rank">{rankEmoji[i] || '🎖️'}</span>
                                        <div className="um-avatar" style={{ background: getColor(p.fname) }}>
                                            {(p.fname||'?').split(' ').map(n=>n[0]).join('').toUpperCase().substring(0,2)}
                                        </div>
                                        <span className="an-lb-name">{p.fname}</span>
                                        <span className="an-lb-sessions">{p.sessionCount} sessions</span>
                                    </div>
                                ))}
                            </div>
                        </div>
                    </section>
                )}

                {/* ════════════════════════ PAYMENTS */}
                {activeTab === 'payments' && (
                    <section className="adm-content">
                        <div className="adm-stats-grid">
                            {[
                                { label: 'Total Revenue',       val: `₱${totalRevenue.toFixed(2)}`, icon: 'fas fa-dollar-sign',  color: '#10b981' },
                                { label: 'Pending Payments',    val: `₱${pendingPays.toFixed(2)}`,  icon: 'fas fa-clock',        color: '#f59e0b' },
                                { label: 'Completed',           val: completedPays,                  icon: 'fas fa-check-circle', color: '#3b82f6', sub: 'transactions' },
                                { label: 'Average Transaction', val: `₱${avgTx.toFixed(2)}`,        icon: 'fas fa-chart-line',   color: '#8b5cf6' },
                            ].map(c => (
                                <div className="adm-stat-card" key={c.label}>
                                    <div className="adm-stat-top">
                                        <span>{c.label}</span>
                                        <i className={c.icon} style={{ color: c.color }}></i>
                                    </div>
                                    <h2>{c.val}</h2>
                                    {c.sub && <p className="adm-stat-sub" style={{ color: '#94a3b8' }}>{c.sub}</p>}
                                </div>
                            ))}
                        </div>

                        <div className="um-search-wrap" style={{ marginBottom: '1.25rem' }}>
                            <i className="fas fa-search um-search-icon"></i>
                            <input className="um-search" type="text" placeholder="Search by invoice, patient, or therapist..."
                                value={paySearch} onChange={e => setPaySearch(e.target.value)} />
                        </div>

                        <div className="um-card">
                            <div className="pay-table-header">
                                <div>
                                    <h3>All Transactions</h3>
                                    <p className="adm-stat-sub">Complete payment history</p>
                                </div>
                            </div>
                            <table className="um-table">
                                <thead>
                                    <tr>
                                        <th>INVOICE</th>
                                        <th>PATIENT</th>
                                        <th>THERAPIST</th>
                                        <th>DATE</th>
                                        <th>DUE DATE</th>
                                        <th>AMOUNT</th>
                                        <th>STATUS</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {filteredPayments.length === 0 && (
                                        <tr><td colSpan={7} className="um-empty">No transactions found.</td></tr>
                                    )}
                                    {filteredPayments.map(p => {
                                        const patientName  = allUsers.find(u => String(u.id) === String(p.patient_id))?.fname  || '—';
                                        const therapistName = allUsers.find(u => String(u.id) === String(p.therapist_id))?.fname || '—';
                                        const status = effectiveStatus(p);

                                        // colour coding per status
                                        const statusStyles = {
                                            completed:   { bg: '#dcfce7', text: '#166534' },
                                            paid:        { bg: '#dcfce7', text: '#166534' },
                                            pending:     { bg: '#fef3c7', text: '#b45309' },
                                            'due today': { bg: '#fff7ed', text: '#c2410c' },
                                            overdue:     { bg: '#fee2e2', text: '#dc2626' },
                                            cancelled:   { bg: '#f1f5f9', text: '#64748b' },
                                        };
                                        const style = statusStyles[status] || { bg: '#f1f5f9', text: '#64748b' };

                                        // display label
                                        const statusLabel = {
                                            completed:   '✓ Completed',
                                            paid:        '✓ Paid',
                                            pending:     '⏳ Pending',
                                            'due today': '⚠ Due Today',
                                            overdue:     '✕ Overdue',
                                            cancelled:   '— Cancelled',
                                        }[status] || status;

                                        return (
                                            <tr key={p.id}>
                                                <td><strong>{p.invoice_id || `INV-${shortId(p.id)}`}</strong></td>
                                                <td>
                                                    <div style={{ display:'flex', alignItems:'center', gap:'0.5rem' }}>
                                                        <div className="um-avatar" style={{ background: getColor(patientName), width:28, height:28, fontSize:'0.65rem', flexShrink:0 }}>
                                                            {patientName.split(' ').map(n=>n[0]).join('').toUpperCase().substring(0,2)}
                                                        </div>
                                                        <span>{patientName}</span>
                                                    </div>
                                                </td>
                                                <td>{therapistName}</td>
                                                <td style={{ color:'#64748b', fontSize:'0.83rem' }}>
                                                    {(p.payment_date || p.created_at)?.slice(0, 10) || '—'}
                                                </td>
                                                <td style={{ color: p.due_date && p.due_date <= today && status !== 'completed' ? '#dc2626' : '#64748b', fontSize:'0.83rem', fontWeight: p.due_date === today ? 700 : 400 }}>
                                                    {p.due_date || '—'}
                                                </td>
                                                <td><strong>₱{parseFloat(p.amount || 0).toFixed(2)}</strong></td>
                                                <td>
                                                    <span className="pay-status-badge" style={{ background: style.bg, color: style.text, fontWeight:600, whiteSpace:'nowrap' }}>
                                                        {statusLabel}
                                                    </span>
                                                </td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </table>
                        </div>
                    </section>
                )}

            </main>

            {/* ════════════════════════ ADD / EDIT USER MODAL */}
            {showAddModal && (
                <div className="adm-modal-overlay" onClick={closeModal}>
                    <div className="adm-modal" onClick={e => e.stopPropagation()}>
                        <div className="adm-modal-header">
                            <h3>{editUser ? 'Edit User' : 'Add New User'}</h3>
                            <button className="adm-modal-close" onClick={closeModal}>&times;</button>
                        </div>
                        <div className="adm-modal-body">
                            {formError && <p className="adm-form-error">{formError}</p>}
                            <div className="adm-form-group">
                                <label>Full Name</label>
                                <input
                                    type="text"
                                    placeholder="e.g. John Doe"
                                    value={addForm.fname}
                                    onChange={e => setAddForm(f => ({ ...f, fname: e.target.value }))}
                                />
                            </div>
                            <div className="adm-form-row">
                                <div className="adm-form-group">
                                    <label>Email</label>
                                    <input
                                        type="email"
                                        placeholder="email@example.com"
                                        value={addForm.email}
                                        onChange={e => setAddForm(f => ({ ...f, email: e.target.value }))}
                                    />
                                </div>
                                <div className="adm-form-group">
                                    <label>Password</label>
                                    <input
                                        type={editUser ? 'text' : 'password'}
                                        placeholder={editUser ? '(unchanged)' : 'Set a password'}
                                        value={addForm.password}
                                        onChange={e => setAddForm(f => ({ ...f, password: e.target.value }))}
                                        disabled={!!editUser}
                                    />
                                </div>
                            </div>
                            <div className="adm-form-group">
                                <label>Role</label>
                                <select value={addForm.role} onChange={e => setAddForm(f => ({ ...f, role: e.target.value }))}>
                                    <option value="patient">Patient</option>
                                    <option value="therapist">Therapist</option>
                                    <option value="admin">Admin</option>
                                </select>
                            </div>
                            {/* Therapist assignment — only when editing a patient */}
                            {editUser && addForm.role === 'patient' && (
                                <div className="adm-form-group">
                                    <label>Assigned Therapist</label>
                                    <select
                                        value={assignedTherapistId}
                                        onChange={e => setAssignedTherapistId(e.target.value)}
                                    >
                                        <option value="">— None —</option>
                                        {therapists.map(t => (
                                            <option key={t.id} value={t.id}>{t.fname}</option>
                                        ))}
                                    </select>
                                </div>
                            )}
                        </div>
                        <div className="adm-modal-footer">
                            <button className="adm-btn-cancel" onClick={closeModal} disabled={formSaving}>Cancel</button>
                            <button className="adm-btn-save" onClick={handleSaveUser} disabled={formSaving}>
                                {formSaving ? 'Saving...' : editUser ? 'Save Changes' : 'Add User'}
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}