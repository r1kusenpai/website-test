import React, { useState, useEffect, useRef } from 'react';
import { useAuth } from '../context/ZyntheraContext';
import '../css/therapist.css';

// ── Supabase config ──────────────────────────────────────────────────────────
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

const sbInsert = (table, body) =>
    fetch(`${SUPABASE_URL}/rest/v1/${table}`, {
        method: 'POST',
        headers: {
            apikey: SUPABASE_ANON_KEY,
            Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
            'Content-Type': 'application/json',
            Prefer: 'return=representation',
        },
        body: JSON.stringify(body),
    }).then(r => r.json());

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

const sbDelete = (table, id) =>
    fetch(`${SUPABASE_URL}/rest/v1/${table}?id=eq.${id}`, {
        method: 'DELETE',
        headers: {
            apikey: SUPABASE_ANON_KEY,
            Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
        },
    });

const nextIdForRole = async (role) => {
    const ROLE_BASE = { admin: 101010, therapist: 202020, patient: 303030 };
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
        return base + 1;
    } catch {
        return base + 1;
    }
};

// ── Avatar colour helper ────────────────────────────────────────────────────
const AVATAR_COLORS = ['#3b82f6','#8b5cf6','#10b981','#f59e0b','#ef4444','#ec4899','#14b8a6'];
const avatarColor = (str) => AVATAR_COLORS[(str || '').charCodeAt(0) % AVATAR_COLORS.length];

const shortId = (id) => {
    if (id === null || id === undefined) return '—';
    return String(id).substring(0, 8);
};

export default function Therapist() {
    const { user, logout } = useAuth();
    const [activeTab, setActiveTab] = useState('dashboard');

    // ── data ─────────────────────────────────────────────────────────────────
    const [patients,        setPatients]        = useState([]);
    const [programs,        setPrograms]        = useState([]);
    const [appointments,    setAppointments]    = useState([]);
    const [assignments,     setAssignments]     = useState([]); // patient_therapist_assignments
    const [programPatients, setProgramPatients] = useState([]); // program_patients (program↔patient links)
    const [loading,         setLoading]         = useState(true);

    // ── programs tab local state ─────────────────────────────────────────────
    const [showProgramModal,     setShowProgramModal]     = useState(false);
    const [editProgram,          setEditProgram]          = useState(null);
    const [programForm,          setProgramForm]          = useState({ title: '', description: '', duration_weeks: '' });
    const [videoLibrary,         setVideoLibrary]         = useState([]);
    const [selectedExercises,    setSelectedExercises]    = useState({});
    const [programAssignPatients, setProgramAssignPatients] = useState([]); // multi-select
    const [programSaving,        setProgramSaving]        = useState(false);
    const [showViewProgram,      setShowViewProgram]      = useState(false);
    const [viewProgramData,      setViewProgramData]      = useState(null);  // { program, exercises }
    const [viewProgramLoading,   setViewProgramLoading]   = useState(false);
    // ── edit program modal ────────────────────────────────────────────────────
    const [showEditProgramModal, setShowEditProgramModal] = useState(false);
    const [editProgramData,      setEditProgramData]      = useState(null);   // the program being edited
    const [editProgramForm,      setEditProgramForm]      = useState({ title: '', description: '', duration_weeks: '' });
    const [editProgramExercises, setEditProgramExercises] = useState([]);     // existing rows from program_exercises
    const [editProgramSaving,    setEditProgramSaving]    = useState(false);
    const [addExForm,            setAddExForm]            = useState({ exercise_id: '', sets: 1, reps: 15 });
    const [editProgramEnrolled,  setEditProgramEnrolled]  = useState([]);     // program_patients rows for this program
    const [enrollPatientId,      setEnrollPatientId]      = useState('');     // selected patient to enroll
    const [enrollSaving,         setEnrollSaving]         = useState(false);

    // ── patients tab local state ─────────────────────────────────────────────
    const [patientSearch,       setPatientSearch]       = useState('');
    const [selectedProgramId,   setSelectedProgramId]   = useState(null);
    const [showNewPatientModal, setShowNewPatientModal] = useState(false);
    const [newPatientForm,      setNewPatientForm]      = useState({ fname: '', email: '', password: '' });
    const [newPatientError,     setNewPatientError]     = useState('');
    const [newPatientLoading,   setNewPatientLoading]   = useState(false);

    // ── appointments tab local state ─────────────────────────────────────────
    const APPOINTMENT_FEE = 200;
    const [showApptModal,      setShowApptModal]      = useState(false);
    const [apptForm,           setApptForm]           = useState({ patient_id: '', appointment_date: '', appointment_time: '', appointment_type: 'Therapy Session', notes: '' });
    const [apptSuccess,        setApptSuccess]        = useState(false);
    const [lastApptPatient,    setLastApptPatient]    = useState(null);
    const [apptError,          setApptError]          = useState('');
    const [apptBlockedTimes,   setApptBlockedTimes]   = useState([]);
    const [apptExistingAppts,  setApptExistingAppts]  = useState([]);
    const [apptLoadingSlots,   setApptLoadingSlots]   = useState(false);
    const [apptPaymentMethod,  setApptPaymentMethod]  = useState('cash');
    const [apptBookedPayment,  setApptBookedPayment]  = useState(null);

    // ── view patient modal state ──────────────────────────────────────────────
    const [showViewPatient,  setShowViewPatient]  = useState(false);
    const [viewPatient,      setViewPatient]      = useState(null);
    const [viewProgramId,    setViewProgramId]    = useState('');
    const [viewProgramSaving, setViewProgramSaving] = useState(false);

    // ── notification panel ────────────────────────────────────────────────────
    const [showNotifPanel, setShowNotifPanel] = useState(false);
    const notifRef = useRef(null);

    // ── user dropdown ─────────────────────────────────────────────────────────
    const [showUserMenu, setShowUserMenu] = useState(false);
    const userMenuRef = useRef(null);

    const initials    = (user?.userName || 'T').split(' ').map(n => n[0]).join('').toUpperCase().substring(0, 2);
    const displayName = user?.userName || 'Therapist';

    const getGreeting = () => {
        const h = new Date().getHours();
        return h < 12 ? 'Good Morning' : h < 18 ? 'Good Afternoon' : 'Good Evening';
    };

    // ── fetch all data ────────────────────────────────────────────────────────
    const fetchAll = async () => {
        setLoading(true);
        try {
            const therapistId = user?.id;
            console.log('[Therapist] fetchAll with therapistId:', therapistId);

            // Step 1: fetch programs, appointments, and therapist assignments in parallel
            const [progs, appts, assigns] = await Promise.all([
                sbFetch(`programs?created_by=eq.${therapistId}&select=*`),
                sbFetch(`appointments?therapist_id=eq.${therapistId}&select=*&order=appointment_date.asc`),
                sbFetch(`patient_therapist_assignments?therapist_id=eq.${therapistId}&select=*`),
            ]);

            const progList   = Array.isArray(progs)   ? progs   : [];
            const apptList   = Array.isArray(appts)   ? appts   : [];
            const assignList = Array.isArray(assigns) ? assigns : [];

            setPrograms(progList);
            setAppointments(apptList);
            setAssignments(assignList);

            // Step 2: fetch program_patients for all programs belonging to this therapist
            let ppList = [];
            if (progList.length > 0) {
                const ppResults = await Promise.all(
                    progList.map(p => sbFetch(`program_patients?program_id=eq.${p.id}&select=*`))
                );
                ppList = ppResults.flat().filter(Boolean);
            }
            setProgramPatients(ppList);
            console.log('[Therapist] program_patients:', ppList);

            // Step 3: collect all patient IDs from program_patients + therapist assignments + appointments
            const patientIdSet = new Set([
                ...ppList.map(pp => String(pp.patient_id)).filter(Boolean),
                ...assignList.map(a => String(a.patient_id)).filter(Boolean),
                ...apptList.map(a => String(a.patient_id)).filter(Boolean),
            ]);
            const combinedIds = [...patientIdSet];
            console.log('[Therapist] combined patient IDs:', combinedIds);

            if (combinedIds.length > 0) {
                const results = await Promise.all(
                    combinedIds.map(id => sbFetch(`profiles?id=eq.${id}&select=*`))
                );
                const pats = results.flat().filter(p => p && p.id && p.role === 'patient');
                console.log('[Therapist] final patients loaded:', pats);
                setPatients(pats);
            } else {
                setPatients([]);
            }

        } catch (e) {
            console.error('[Therapist] fetchAll error:', e);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => { if (user?.id) fetchAll(); }, [user]);

    // ── derived values ────────────────────────────────────────────────────────
    const today     = new Date().toISOString().slice(0, 10);
    const todayAppts = appointments.filter(a => a.appointment_date === today);
    const thisWeekAppts = appointments.filter(a => {
        const d = new Date(a.appointment_date);
        const now = new Date();
        const weekStart = new Date(now); weekStart.setDate(now.getDate() - now.getDay());
        const weekEnd   = new Date(weekStart); weekEnd.setDate(weekStart.getDate() + 6);
        return d >= weekStart && d <= weekEnd;
    });
    const upcomingAppts   = appointments.filter(a => a.appointment_date > today && a.status !== 'completed' && a.status !== 'cancelled');
    const completedAppts  = appointments.filter(a => a.status === 'completed');

    // enrolledCount — see programsWithCount block below

    // programs + enrolled count per program (from program_patients table)
    const myProgramIds = programs.map(p => p.id);
    const programsWithCount = programs.map(p => ({
        ...p,
        enrolledCount: programPatients.filter(pp => pp.program_id === p.id).length,
    }));

    // patients with program status — uses program_patients table
    const selectedProgram = programs.find(p => p.id === selectedProgramId) || null;
    const patientsWithStatus = patients.map(p => ({
        ...p,
        hasProgram: programPatients.some(pp => String(pp.patient_id) === String(p.id)),
    })).filter(p => {
        if (selectedProgramId && !programPatients.some(pp => pp.program_id === selectedProgramId && String(pp.patient_id) === String(p.id))) return false;
        if (!patientSearch) return true;
        return p.fname?.toLowerCase().includes(patientSearch.toLowerCase()) ||
               p.email?.toLowerCase().includes(patientSearch.toLowerCase());
    });

    const patientsWithProgram = patients.filter(p =>
        programPatients.some(pp => String(pp.patient_id) === String(p.id))
    );

    // enrolledCount = unique patients across all programs of this therapist
    const enrolledCount = [...new Set(programPatients.map(pp => pp.patient_id))].length;

    // recent activity from appointments
    const recentActivity = [...appointments]
        .sort((a, b) => new Date(b.created_at || b.appointment_date) - new Date(a.created_at || a.appointment_date))
        .slice(0, 5);

    // ── program CRUD ──────────────────────────────────────────────────────────
    const openCreateProgram = async () => {
        setEditProgram(null);
        setProgramForm({ title: '', description: '', duration_weeks: '' });
        setSelectedExercises({});
        setProgramAssignPatients([]);
        // fetch video_library exercises
        if (videoLibrary.length === 0) {
            const vids = await sbFetch('video_library?select=*&order=title.asc');
            setVideoLibrary(Array.isArray(vids) ? vids : []);
        }
        setShowProgramModal(true);
    };

    const openEditProgram = async (p) => {
        setEditProgramData(p);
        setEditProgramForm({ title: p.title || '', description: p.description || '', duration_weeks: p.duration || '' });
        setEditProgramExercises([]);
        setAddExForm({ exercise_id: '', sets: 1, reps: 15 });
        setEnrollPatientId('');
        // Seed enrolled patients from already-loaded programPatients state
        const alreadyEnrolled = programPatients.filter(pp => pp.program_id === p.id);
        setEditProgramEnrolled(alreadyEnrolled);
        setShowEditProgramModal(true);
        // fetch existing exercises + video library in parallel
        const [exRows, vids] = await Promise.all([
            sbFetch(`program_assigned_exercises?program_id=eq.${p.id}&select=*`),
            videoLibrary.length === 0 ? sbFetch('video_library?select=*&order=title.asc') : Promise.resolve(videoLibrary),
        ]);
        const vidList = Array.isArray(vids) ? vids : videoLibrary;
        if (vidList !== videoLibrary) setVideoLibrary(vidList);
        console.log('[EditProgram] raw exRows:', exRows);
        const enriched = (Array.isArray(exRows) ? exRows : []).map(e => {
            const sets = Number(e.sets ?? e.set_count ?? e.sets_count ?? 0) || 1;
            const reps = Number(e.reps ?? e.rep_count ?? e.reps_count ?? 0) || 15;
            const name = e.name || vidList.find(v => v.id === e.video_id)?.title || 'Exercise';
            console.log('[EditProgram] exercise row:', e, '→ sets:', sets, 'reps:', reps);
            return { ...e, name, sets, reps };
        });
        console.log('[EditProgram] enriched:', enriched);
        setEditProgramExercises(enriched);
        // default add-exercise dropdown to first unused exercise
        const usedIds = enriched.map(e => e.video_id);
        const firstUnused = vidList.find(v => !usedIds.includes(v.id));
        if (firstUnused) setAddExForm(f => ({ ...f, exercise_id: firstUnused.id }));
    };

    const handleSaveEditExercise = async (ex) => {
        const result = await sbUpdate('program_assigned_exercises', ex.id, { sets: ex.sets || 1, reps: ex.reps || 15 });
        console.log('[SaveExercise] update result:', result);
    };

    const handleRemoveEditExercise = async (exId) => {
        await sbDelete('program_assigned_exercises', exId);
        setEditProgramExercises(prev => prev.filter(e => e.id !== exId));
    };

    const handleAddEditExercise = async () => {
        if (!addExForm.exercise_id) return;
        const name = videoLibrary.find(v => v.id === addExForm.exercise_id)?.title || '';
        const created = await sbInsert('program_assigned_exercises', {
            program_id:     editProgramData.id,
            video_id:    addExForm.exercise_id,
            sets:           addExForm.sets,
            reps:           addExForm.reps,
            exercise_order: editProgramExercises.length + 1,
        });
        if (Array.isArray(created) && created[0]) {
            setEditProgramExercises(prev => [...prev, { ...created[0], name }]);
            // pick next unused exercise
            const usedIds = [...editProgramExercises.map(e => e.video_id), addExForm.exercise_id];
            const next = videoLibrary.find(v => !usedIds.includes(v.id));
            setAddExForm({ exercise_id: next?.id || '', sets: 1, reps: 15 });
        }
    };

    const handleEnrollPatient = async () => {
        if (!enrollPatientId || !editProgramData) return;
        // Prevent duplicate enrolment
        if (editProgramEnrolled.some(pp => String(pp.patient_id) === String(enrollPatientId))) return;
        setEnrollSaving(true);
        try {
            const created = await sbInsert('program_patients', {
                program_id: editProgramData.id,
                patient_id: parseInt(enrollPatientId),
            });
            if (Array.isArray(created) && created[0]) {
                setEditProgramEnrolled(prev => [...prev, created[0]]);
                setProgramPatients(prev => [...prev, created[0]]);
            }
            setEnrollPatientId('');
        } catch (e) {
            console.error(e);
        } finally {
            setEnrollSaving(false);
        }
    };

    const handleUnenrollPatient = async (ppId) => {
        if (!window.confirm('Remove this patient from the program?')) return;
        await sbDelete('program_patients', ppId);
        setEditProgramEnrolled(prev => prev.filter(pp => pp.id !== ppId));
        setProgramPatients(prev => prev.filter(pp => pp.id !== ppId));
    };


    const handleSaveEditProgram = async () => {
        if (!editProgramForm.title) return;
        setEditProgramSaving(true);
        try {
            const updated = await sbUpdate('programs', editProgramData.id, {
                title:       editProgramForm.title,
                description: editProgramForm.description,
                duration:    editProgramForm.duration_weeks || null,
            });
            setPrograms(prev => prev.map(p => p.id === editProgramData.id ? { ...p, ...updated[0] } : p));
            setShowEditProgramModal(false);
        } catch (e) {
            console.error(e);
        } finally {
            setEditProgramSaving(false);
        }
    };

    const toggleExercise = (exId) => {
        setSelectedExercises(prev => {
            if (prev[exId]) {
                const next = { ...prev }; delete next[exId]; return next;
            }
            return { ...prev, [exId]: { sets: 1, reps: 15 } };
        });
    };

    const updateExercise = (exId, field, value) => {
        setSelectedExercises(prev => ({ ...prev, [exId]: { ...prev[exId], [field]: parseInt(value) || 1 } }));
    };

    const handleSaveProgram = async () => {
        if (!programForm.title) return;
        setProgramSaving(true);
        try {
            if (editProgram) {
                const updated = await sbUpdate('programs', editProgram.id, {
                    title:       programForm.title,
                    description: programForm.description,
                    duration:    programForm.duration_weeks || null,
                });
                setPrograms(prev => prev.map(p => p.id === editProgram.id ? { ...p, ...updated[0] } : p));
            } else {
                // Create the program
                const created = await sbInsert('programs', {
                    title:       programForm.title,
                    description: programForm.description,
                    duration:    programForm.duration_weeks || null,
                    created_by:  String(user?.id),
                    status:      'active',
                });
                if (Array.isArray(created) && created[0]) {
                    const newProg = created[0];
                    setPrograms(prev => [newProg, ...prev]);

                    // Insert selected exercises into program_assigned_exercises
                    const exEntries = Object.entries(selectedExercises);
                    if (exEntries.length > 0) {
                        await Promise.all(exEntries.map(([vid_id, { sets, reps }], idx) =>
                            sbInsert('program_assigned_exercises', {
                                program_id:     newProg.id,
                                video_id:    parseInt(vid_id),
                                sets,
                                reps,
                                exercise_order: idx + 1,
                            })
                        ));
                    }

                    // Assign program to multiple patients via program_patients table
                    if (programAssignPatients.length > 0) {
                        const ppCreated = await Promise.all(programAssignPatients.map(patientId =>
                            sbInsert('program_patients', {
                                program_id: newProg.id,
                                patient_id: parseInt(patientId),
                            })
                        ));
                        const newPP = ppCreated.flat().filter(r => r && r.id);
                        if (newPP.length > 0) setProgramPatients(prev => [...prev, ...newPP]);
                    }
                }
            }
            setShowProgramModal(false);
        } catch (e) {
            console.error(e);
        } finally {
            setProgramSaving(false);
        }
    };

    const openViewProgram = async (prog) => {
        setViewProgramData(null);
        setShowViewProgram(true);
        setViewProgramLoading(true);
        try {
            const exRows = await sbFetch(`program_assigned_exercises?program_id=eq.${prog.id}&select=*`);
            console.log('[ViewProgram] raw program_assigned_exercises:', exRows);
            let enriched = Array.isArray(exRows) ? exRows : [];
            // Always fetch video_library to get titles and normalise sets/reps column names
            let vidList = videoLibrary;
            if (vidList.length === 0) {
                const vids = await sbFetch('video_library?select=*&order=title.asc');
                vidList = Array.isArray(vids) ? vids : [];
                setVideoLibrary(vidList);
            }
            enriched = enriched.map(e => {
                const sets = Number(e.sets ?? e.set_count ?? e.sets_count ?? 0) || 1;
                const reps = Number(e.reps ?? e.rep_count ?? e.reps_count ?? 0) || 15;
                const name = e.name || vidList.find(v => v.id === e.video_id)?.title || 'Exercise';
                return { ...e, name, sets, reps };
            });
            console.log('[ViewProgram] enriched exercises:', enriched);

            // Find patients enrolled in this specific program
            const enrolledLinks = programPatients.filter(pp => pp.program_id === prog.id);
            const enrolledPatients = patients.filter(p =>
                enrolledLinks.some(link => String(link.patient_id) === String(p.id))
            );

            setViewProgramData({ program: prog, exercises: enriched, enrolledPatients });
        } catch (e) {
            console.error(e);
        } finally {
            setViewProgramLoading(false);
        }
    };

    const handleDeleteProgram = async (id) => {
        if (!window.confirm('Delete this program?')) return;
        await sbDelete('programs', id);
        setPrograms(prev => prev.filter(p => p.id !== id));
    };

    // ── appointment CRUD ──────────────────────────────────────────────────────
    const loadApptSlots = async (date) => {
        if (!date || !user?.id) return;
        setApptLoadingSlots(true);
        try {
            const [blocked, existing] = await Promise.all([
                sbFetch(`blocked_time?therapist_id=eq.${user.id}&blocked_date=eq.${date}&select=*`),
                sbFetch(`appointments?therapist_id=eq.${user.id}&appointment_date=eq.${date}&status=neq.cancelled&select=appointment_time`),
            ]);
            setApptBlockedTimes(Array.isArray(blocked) ? blocked : []);
            setApptExistingAppts(Array.isArray(existing) ? existing : []);
        } catch (e) {
            console.error(e);
            setApptBlockedTimes([]);
            setApptExistingAppts([]);
        } finally {
            setApptLoadingSlots(false);
        }
    };

    const buildApptTimeSlots = () => {
        const slots = [];
        for (let h = 8; h < 17; h++) {
            for (const m of [0, 30]) {
                slots.push(`${String(h).padStart(2,'0')}:${String(m).padStart(2,'0')}`);
            }
        }
        const now = new Date();
        const todayStr = now.toISOString().slice(0,10);
        return slots.map(slot => {
            const [sh, sm] = slot.split(':').map(Number);
            const slotMin = sh * 60 + sm;
            const slotEnd = slotMin + 60;
            let isPast = false;
            if (apptForm.appointment_date === todayStr) {
                isPast = slotMin <= (now.getHours() * 60 + now.getMinutes());
            }
            const isBlockedByAdmin = apptBlockedTimes.some(b => {
                if (b.is_full_day) return true;
                const [bsh, bsm] = (b.start_time || '00:00').split(':').map(Number);
                const [beh, bem] = (b.end_time || '23:59').split(':').map(Number);
                return Math.max(slotMin, bsh * 60 + bsm) < Math.min(slotEnd, beh * 60 + bem);
            });
            const isBooked = apptExistingAppts.some(appt => {
                const [ah, am] = (appt.appointment_time || '00:00').split(':').map(Number);
                const apptMin = ah * 60 + am;
                const apptEnd = apptMin + 60;
                return Math.max(slotMin, apptMin) < Math.min(slotEnd, apptEnd);
            });
            const isBlocked = isBlockedByAdmin || isBooked;
            return { slot, isPast, isBlocked, isBooked, disabled: isPast || isBlocked };
        });
    };

    const fmtTime12 = (t) => {
        if (!t) return '—';
        const [h, m] = t.split(':').map(Number);
        const period = h >= 12 ? 'PM' : 'AM';
        const h12 = h % 12 || 12;
        return `${h12}:${String(m).padStart(2,'0')} ${period}`;
    };

    const handleSaveAppt = async () => {
        setApptError('');
        if (!apptForm.patient_id)        { setApptError('Please select a patient.');   return; }
        if (!apptForm.appointment_date)  { setApptError('Please select a date.');      return; }
        if (!apptForm.appointment_time)  { setApptError('Please select a time slot.'); return; }

        try {
            // ── Step 1: Insert appointment ────────────────────────────────────
            const apptRes = await fetch(`${SUPABASE_URL}/rest/v1/appointments`, {
                method: 'POST',
                headers: {
                    apikey: SUPABASE_ANON_KEY,
                    Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
                    'Content-Type': 'application/json',
                    Prefer: 'return=representation',
                },
                body: JSON.stringify({
                    patient_id:       parseInt(apptForm.patient_id),
                    therapist_id:     user?.id,
                    appointment_date: apptForm.appointment_date,
                    appointment_time: apptForm.appointment_time + ':00',
                    appointment_type: apptForm.appointment_type,
                    notes:            apptForm.notes || null,
                    status:           'scheduled',
                }),
            });
            const apptJson = await apptRes.json();
            if (!apptRes.ok) {
                console.error('[handleSaveAppt] Appointment error:', apptJson);
                setApptError(apptJson?.message || 'Failed to save appointment. Please try again.');
                return;
            }
            const newAppt = Array.isArray(apptJson) ? apptJson[0] : apptJson;
            if (!newAppt) { setApptError('Appointment was not saved. Please try again.'); return; }

            // ── Step 2: Compute due_date (mirrors patient wizard logic) ────────
            let dueDate = apptForm.appointment_date; // cash → due on appointment day
            if (apptPaymentMethod === 'paypal') {
                const d = new Date(apptForm.appointment_date + 'T00:00:00');
                d.setDate(d.getDate() - 1);
                dueDate = d.toISOString().slice(0, 10);
            }

            // ── Step 3: Insert payment record ─────────────────────────────────
            const payRes = await fetch(`${SUPABASE_URL}/rest/v1/payments`, {
                method: 'POST',
                headers: {
                    apikey: SUPABASE_ANON_KEY,
                    Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
                    'Content-Type': 'application/json',
                    Prefer: 'return=representation',
                },
                body: JSON.stringify({
                    patient_id:     parseInt(apptForm.patient_id),
                    therapist_id:   user?.id,
                    appointment_id: newAppt.id,
                    amount:         APPOINTMENT_FEE,
                    payment_method: apptPaymentMethod,
                    status:         'unpaid',
                    due_date:       dueDate,
                    notes:          'Therapy Session',
                }),
            });
            const payJson = await payRes.json();
            const newPayment = payRes.ok ? (Array.isArray(payJson) ? payJson[0] : payJson) : null;
            if (!payRes.ok) {
                console.error('[handleSaveAppt] Payment error:', payJson);
                // Appointment already created — still show success but warn
            }

            // ── Step 4: Update local state ────────────────────────────────────
            setAppointments(prev =>
                [...prev, newAppt].sort((a,b) => a.appointment_date.localeCompare(b.appointment_date))
            );
            setApptBookedPayment(newPayment || null);

            const patName = patients.find(p => String(p.id) === String(apptForm.patient_id))?.fname || 'Patient';
            setLastApptPatient(patName);
            setApptSuccess(true);
            setApptForm({ patient_id: '', appointment_date: '', appointment_time: '', appointment_type: 'Therapy Session', notes: '' });
            setApptPaymentMethod('cash');
            setApptBlockedTimes([]);
            setApptExistingAppts([]);

        } catch (e) {
            console.error('[handleSaveAppt] Unexpected error:', e);
            setApptError('An unexpected error occurred. Please try again.');
        }
    };

    const openScheduleForPatient = (patientId) => {
        setApptForm(f => ({ ...f, patient_id: patientId, appointment_date: '', appointment_time: '' }));
        setApptSuccess(false);
        setApptError('');
        setApptBlockedTimes([]);
        setApptExistingAppts([]);
        setApptPaymentMethod('cash');
        setApptBookedPayment(null);
        setShowApptModal(true);
    };

    const openViewPatient = (p) => {
        setViewPatient(p);
        const existing = assignments.find(a => a.patient_id === p.id && a.program_id);
        setViewProgramId(existing?.program_id || '');
        setShowViewPatient(true);
    };

    const handleSaveViewProgram = async () => {
        if (!viewPatient || !viewProgramId) return;
        setViewProgramSaving(true);
        try {
            const created = await sbInsert('program_patients', {
                program_id: parseInt(viewProgramId),
                patient_id: viewPatient.id,
            });
            if (Array.isArray(created) && created[0]) {
                setProgramPatients(prev => [...prev, created[0]]);
            }
            setShowViewPatient(false);
        } catch (e) {
            console.error(e);
        } finally {
            setViewProgramSaving(false);
        }
    };

    const handleCompleteAppt = async (id) => {
        await sbUpdate('appointments', id, { status: 'completed' });
        setAppointments(prev => prev.map(a => a.id === id ? { ...a, status: 'completed' } : a));
    };

    const handleCancelAppt = async (id) => {
        if (!window.confirm('Cancel this appointment?')) return;
        await sbUpdate('appointments', id, { status: 'cancelled' });
        setAppointments(prev => prev.map(a => a.id === id ? { ...a, status: 'cancelled' } : a));
    };

    const handleAddNewPatient = async () => {
        setNewPatientError('');
        if (!newPatientForm.fname.trim()) { setNewPatientError('Full name is required.'); return; }
        if (!newPatientForm.email.trim())     { setNewPatientError('Email is required.'); return; }
        if (!newPatientForm.password.trim())  { setNewPatientError('Password is required.'); return; }
        setNewPatientLoading(true);
        try {
            const newId = await nextIdForRole('patient');

            const res = await fetch(`${SUPABASE_URL}/rest/v1/profiles`, {
                method: 'POST',
                headers: {
                    apikey: SUPABASE_ANON_KEY,
                    Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
                    'Content-Type': 'application/json',
                    Prefer: 'return=representation',
                },
                body: JSON.stringify({
                    id:       newId,
                    fname:    newPatientForm.fname.trim(),
                    email:    newPatientForm.email.trim(),
                    password: newPatientForm.password.trim(),
                    role:     'patient',
                }),
            });
            const json = await res.json();

            if (!res.ok) {
                const msg = json?.message || json?.details || 'Failed to create patient. Email may already be in use.';
                setNewPatientError(msg);
                return;
            }

            const newPatient = Array.isArray(json) ? json[0] : json;
            if (!newPatient) { setNewPatientError('Patient was not created. Please try again.'); return; }

            setPatients(prev => [...prev, newPatient]);

            // Link new patient to this therapist
            try {
                const assignment = await sbInsert('patient_therapist_assignments', {
                    patient_id:   newPatient.id,
                    therapist_id: user?.id,
                    status:       'active',
                });
                if (Array.isArray(assignment) && assignment[0]) {
                    setAssignments(prev => [...prev, assignment[0]]);
                }
            } catch (assignErr) {
                console.error('[handleAddNewPatient] Failed to create assignment:', assignErr);
            }

            setShowNewPatientModal(false);
            setNewPatientForm({ fname: '', email: '', password: '' });

        } catch (err) {
            setNewPatientError('An unexpected error occurred.');
            console.error(err);
        } finally {
            setNewPatientLoading(false);
        }
    };

    const patientName = (id) => patients.find(p => p.id === id)?.fname || id;

    const statusBadgeClass = (s) => {
        if (s === 'completed') return 'th-badge th-badge-green';
        if (s === 'cancelled') return 'th-badge th-badge-red';
        return 'th-badge th-badge-blue';
    };

    // ── nav items ─────────────────────────────────────────────────────────────
    const navItems = [
        { key: 'dashboard',    icon: 'fas fa-th-large',       label: 'Dashboard'    },
        { key: 'programs',     icon: 'far fa-file-alt',       label: 'Programs'     },
        { key: 'patients',     icon: 'fas fa-user-friends',   label: 'Patients'     },
        { key: 'appointments', icon: 'far fa-calendar-alt',   label: 'Appointments' },
    ];

    const tabLabel = { dashboard: `${getGreeting()}, Dr. ${displayName.split(' ')[0]}`, programs: 'Programs', patients: 'Patients', appointments: 'Appointments' };

    // ── Notification items ────────────────────────────────────────────────────
    // 1. Today's appointments
    const thNotifAppts = appointments
        .filter(a => {
            const diff = Math.ceil((new Date(a.appointment_date) - new Date(today)) / 86400000);
            return diff >= 0 && diff <= 3 && a.status !== 'cancelled' && a.status !== 'completed';
        })
        .slice(0, 5)
        .map(a => {
            const patName = patients.find(p => String(p.id) === String(a.patient_id))?.fname || 'Patient';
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
                icon: 'fas fa-calendar-check',
                color: '#3b82f6',
                bg: '#dbeafe',
                title: `Appointment: ${patName}`,
                sub: `${when}, ${fmtDate} at ${fmtTime}`,
            };
        });

    // 2. Patients without a program assigned
    const patientsNoProgram = patients
        .filter(p => !programPatients.some(pp => String(pp.patient_id) === String(p.id)))
        .slice(0, 3)
        .map(p => ({
            id: `noprog-${p.id}`,
            icon: 'fas fa-user-clock',
            color: '#d97706',
            bg: '#fef3c7',
            title: `No program: ${p.fname}`,
            sub: 'Patient has no assigned program yet',
        }));

    const thAllNotifs = [...thNotifAppts, ...patientsNoProgram];
    const thUnreadCount = thAllNotifs.length;

    // Close panel on outside click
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
        <div className={`th-root${sidebarCollapsed ? ' th-sidebar-collapsed' : ''}${darkMode ? ' th-dark-mode' : ''}`}>

            {/* ═══════════════════════ SIDEBAR */}
            <nav className={`th-sidebar${sidebarCollapsed ? ' collapsed' : ''}`}>
                <div className="th-logo">
                    <div className="th-logo-icon"><i className="fas fa-wave-square"></i></div>
                    {!sidebarCollapsed && (
                        <div>
                            <h2>ZYNTHERA</h2>
                            <span>Rehab Management</span>
                        </div>
                    )}
                </div>

                <button
                    className="th-sidebar-toggle"
                    onClick={() => setSidebarCollapsed(v => !v)}
                    aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
                    title={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
                >
                    <i className={`fas fa-chevron-${sidebarCollapsed ? 'right' : 'left'}`}></i>
                </button>

                <ul className="th-nav">
                    {navItems.map(({ key, icon, label }) => (
                        <li key={key}
                            className={activeTab === key ? 'active' : ''}
                            onClick={() => setActiveTab(key)}
                            title={sidebarCollapsed ? label : undefined}
                        >
                            <i className={icon}></i>
                            {!sidebarCollapsed && label}
                            {activeTab === key && <span className="th-nav-dot" />}
                        </li>
                    ))}
                </ul>

                <div className="th-sidebar-footer">
                    <button
                        className="th-theme-btn"
                        onClick={() => setDarkMode(v => !v)}
                        title={darkMode ? 'Switch to light mode' : 'Switch to dark mode'}
                        aria-pressed={darkMode}
                    >
                        <i className={`fas fa-${darkMode ? 'sun' : 'moon'}`}></i>
                        {!sidebarCollapsed && <span>{darkMode ? 'Light Mode' : 'Dark Mode'}</span>}
                    </button>
                    <button className="th-about-btn" title="About Us">
                        <i className="fas fa-info-circle"></i>
                        {!sidebarCollapsed && <span>About Us</span>}
                    </button>
                    <button className="th-logout-btn" onClick={logout} title="Sign Out">
                        <i className="fas fa-sign-out-alt"></i>
                        {!sidebarCollapsed && <span>Sign Out</span>}
                    </button>
                </div>
            </nav>

            {/* ═══════════════════════ MAIN */}
            <main className="th-main">

                {/* ── TOP BAR ── */}
                <header className="th-topbar">
                    <h1 className="th-topbar-title">
                        {activeTab === 'dashboard' ? `${getGreeting()}, Dr. ${displayName.split(' ')[0]}` : tabLabel[activeTab] || activeTab}
                    </h1>
                    <div className="th-topbar-right">
                        {/* Search */}
                        <div className="th-search">
                            <i className="fas fa-search th-search-icon"></i>
                            <input type="text" placeholder="Search..." />
                        </div>

                        {/* Bell */}
                        <div className="th-notif-wrap" ref={notifRef}>
                            <button
                                className="th-icon-btn"
                                aria-label="Notifications"
                                onClick={() => setShowNotifPanel(v => !v)}
                            >
                                <i className="fas fa-bell"></i>
                                {thUnreadCount > 0 && (
                                    <span className="th-notif-badge">{thUnreadCount > 9 ? '9+' : thUnreadCount}</span>
                                )}
                            </button>

                            {showNotifPanel && (
                                <div className="th-notif-panel">
                                    <div className="th-notif-panel-header">
                                        <span><i className="fas fa-bell"></i> Notifications</span>
                                        {thUnreadCount > 0 && (
                                            <span className="th-notif-count-badge">{thUnreadCount} new</span>
                                        )}
                                    </div>

                                    {thAllNotifs.length === 0 ? (
                                        <div className="th-notif-empty">
                                            <i className="fas fa-check-circle"></i>
                                            <p>All caught up!</p>
                                        </div>
                                    ) : (
                                        <ul className="th-notif-list">
                                            {thAllNotifs.map(n => (
                                                <li key={n.id} className="th-notif-item">
                                                    <div className="th-notif-icon" style={{ background: n.bg, color: n.color }}>
                                                        <i className={n.icon}></i>
                                                    </div>
                                                    <div className="th-notif-text">
                                                        <strong>{n.title}</strong>
                                                        <span>{n.sub}</span>
                                                    </div>
                                                </li>
                                            ))}
                                        </ul>
                                    )}

                                    <div className="th-notif-panel-footer">
                                        <button onClick={() => { setActiveTab('appointments'); setShowNotifPanel(false); }}>
                                            <i className="far fa-calendar-alt"></i> Appointments
                                        </button>
                                        <button onClick={() => { setActiveTab('patients'); setShowNotifPanel(false); }}>
                                            <i className="fas fa-user-friends"></i> Patients
                                        </button>
                                    </div>
                                </div>
                            )}
                        </div>

                        {/* Settings */}
                        <button className="th-icon-btn" aria-label="Settings">
                            <i className="fas fa-cog"></i>
                        </button>

                        {/* User info + dark avatar */}
                        <div className="th-topbar-user" ref={userMenuRef}>
                            <button
                                className="th-topbar-user-btn"
                                onClick={() => setShowUserMenu(v => !v)}
                                aria-label="Account menu"
                            >
                                <div className="th-topbar-user-text">
                                    <strong>{displayName}</strong>
                                    <span>Therapist</span>
                                </div>
                                <div className="th-topbar-avatar">{initials}</div>
                            </button>

                            {showUserMenu && (
                                <div className="th-user-dropdown">
                                    <div className="th-user-dropdown-header">
                                        <div className="th-user-dropdown-avatar">{initials}</div>
                                        <div>
                                            <strong>{displayName}</strong>
                                            <span>Therapist</span>
                                        </div>
                                    </div>
                                    <div className="th-user-dropdown-body">
                                        <div className="th-user-dropdown-row">
                                            <i className="fas fa-envelope"></i>
                                            <span>{user?.email || '—'}</span>
                                        </div>
                                        <div className="th-user-dropdown-row">
                                            <i className="fas fa-id-badge"></i>
                                            <span>ID: {shortId(user?.id)}</span>
                                        </div>
                                        <div className="th-user-dropdown-row">
                                            <i className="fas fa-user-md"></i>
                                            <span>Role: Therapist</span>
                                        </div>
                                    </div>
                                    <div className="th-user-dropdown-footer">
                                        <button className="th-user-dropdown-logout" onClick={logout}>
                                            <i className="fas fa-sign-out-alt"></i> Sign Out
                                        </button>
                                    </div>
                                </div>
                            )}
                        </div>
                    </div>
                </header>

                {/* ══════════════════════════ DASHBOARD */}
                {activeTab === 'dashboard' && (
                    <section className="th-content">

                        {/* Stat cards */}
                        <div className="th-stats-grid">
                            <div className="th-stat-card">
                                <div className="th-stat-top"><span>Active Patients</span><i className="fas fa-user-friends th-icon-blue"></i></div>
                                <h2>{patients.length}</h2>
                                <p>under your care</p>
                            </div>
                            <div className="th-stat-card">
                                <div className="th-stat-top"><span>Active Programs</span><i className="far fa-file-alt th-icon-green"></i></div>
                                <h2>{programs.length}</h2>
                                <p>rehabilitation programs</p>
                            </div>
                            <div className="th-stat-card">
                                <div className="th-stat-top"><span>Today's Sessions</span><i className="far fa-calendar-check th-icon-purple"></i></div>
                                <h2>{todayAppts.length}</h2>
                                <p>scheduled appointments</p>
                            </div>
                            <div className="th-stat-card">
                                <div className="th-stat-top"><span>Total Appointments</span><i className="fas fa-calendar th-icon-red"></i></div>
                                <h2>{appointments.length}</h2>
                                <p>all time</p>
                            </div>
                        </div>

                        {/* Main grid */}
                        <div className="th-dash-grid">
                            {/* Today's schedule */}
                            <div className="th-card th-schedule-card">
                                <div className="th-card-header">
                                    <h3><i className="far fa-calendar-alt th-icon-blue"></i> Today's Schedule</h3>
                                    <button className="th-btn-dark" onClick={() => setActiveTab('appointments')}>View All</button>
                                </div>
                                <p className="th-sub">Your appointments for today</p>

                                {todayAppts.length === 0 ? (
                                    <div className="th-empty">
                                        <i className="far fa-calendar-plus"></i>
                                        <p>No appointments today</p>
                                    </div>
                                ) : (
                                    <div className="th-appt-list">
                                        {todayAppts.map(a => (
                                            <div key={a.id} className="th-appt-row">
                                                <span className="th-appt-time">{a.appointment_time?.slice(0,5) || '—'}</span>
                                                <span className="th-appt-name">{patientName(a.patient_id)}</span>
                                                <span className={statusBadgeClass(a.status)}>{a.status}</span>
                                            </div>
                                        ))}
                                    </div>
                                )}

                                {upcomingAppts.length > 0 && (
                                    <div className="th-upcoming-section">
                                        <h4>UPCOMING THIS WEEK</h4>
                                        {thisWeekAppts.slice(0, 3).map(a => (
                                            <div key={a.id} className="th-appt-row">
                                                <span className="th-appt-time">{a.appointment_date}</span>
                                                <span className="th-appt-name">{patientName(a.patient_id)}</span>
                                                <span className={statusBadgeClass(a.status)}>{a.status}</span>
                                            </div>
                                        ))}
                                    </div>
                                )}

                                {upcomingAppts.length === 0 && todayAppts.length === 0 && (
                                    <p className="th-sub" style={{ paddingTop: '0.5rem' }}>No upcoming appointments this week.</p>
                                )}
                            </div>

                            {/* Right column */}
                            <div className="th-dash-right">
                                {/* Quick Actions */}
                                <div className="th-card th-quick-actions">
                                    <h4>Quick Actions</h4>
                                    <button className="th-action-row" onClick={() => { setActiveTab('programs'); openCreateProgram(); }}>
                                        <i className="far fa-file-alt"></i> Create New Program
                                    </button>
                                    <button className="th-action-row" onClick={() => setActiveTab('patients')}>
                                        <i className="far fa-user"></i> View All Patients
                                    </button>
                                    <button className="th-action-row" onClick={() => setActiveTab('appointments')}>
                                        <i className="far fa-calendar-alt"></i> Manage Schedule
                                    </button>
                                </div>

                                {/* Recent Activity */}
                                <div className="th-card th-recent-activity">
                                    <h4>Recent Activity</h4>
                                    {recentActivity.length === 0 ? (
                                        <p className="th-sub">No recent activity.</p>
                                    ) : (
                                        recentActivity.map(a => (
                                            <div key={a.id} className="th-activity-row">
                                                <i className="far fa-calendar-alt th-icon-blue"></i>
                                                <div>
                                                    <strong>{patientName(a.patient_id)} – {a.type || 'Appointment'}</strong>
                                                    <span>{a.appointment_date}</span>
                                                </div>
                                            </div>
                                        ))
                                    )}
                                </div>
                            </div>
                        </div>
                    </section>
                )}

                {/* ══════════════════════════ PROGRAMS */}
                {activeTab === 'programs' && (
                    <section className="th-content">
                        <button className="th-btn-dark th-create-btn" onClick={openCreateProgram}>
                            <i className="fas fa-plus"></i> Create Program
                        </button>

                        {/* Summary cards */}
                        <div className="th-prog-stats">
                            <div className="th-stat-card">
                                <div className="th-stat-top"><span>Total Programs</span><i className="far fa-file-alt th-icon-gray"></i></div>
                                <h2>{programs.length}</h2>
                            </div>
                            <div className="th-stat-card">
                                <div className="th-stat-top"><span>Active Programs</span><i className="fas fa-check-circle th-icon-green"></i></div>
                                <h2>{programs.length}</h2>
                            </div>
                            <div className="th-stat-card">
                                <div className="th-stat-top"><span>Patients Enrolled</span><i className="fas fa-user-friends th-icon-purple"></i></div>
                                <h2>{enrolledCount}</h2>
                            </div>
                        </div>

                        {/* Program list */}
                        <div className="th-prog-list">
                            {programsWithCount.length === 0 ? (
                                <div className="th-empty-full"><i className="far fa-file-alt"></i><p>No programs yet. Create your first one!</p></div>
                            ) : (
                                programsWithCount.map(p => (
                                    <div key={p.id} className="th-card th-prog-row">
                                        <div className="th-prog-info">
                                            <strong>{p.title}</strong>
                                            <span><i className="fas fa-user-friends"></i> {p.enrolledCount} enrolled</span>
                                        </div>
                                        <div className="th-prog-actions">
                                            <button className="th-btn-blue"  onClick={() => openViewProgram(p)}>View</button>
                                            <button className="th-btn-orange" onClick={() => openEditProgram(p)}>Edit</button>
                                            <button className="th-btn-red"   onClick={() => handleDeleteProgram(p.id)}>Delete</button>
                                        </div>
                                    </div>
                                ))
                            )}
                        </div>
                    </section>
                )}

                {/* ══════════════════════════ PATIENTS */}
                {activeTab === 'patients' && (
                    <section className="th-content">

                        {/* Program filter banner */}
                        {selectedProgram && (
                            <div style={{ display:'flex', alignItems:'center', gap:'0.75rem', background:'#dbeafe', border:'1px solid #93c5fd', borderRadius:'10px', padding:'0.65rem 1rem', marginBottom:'1.25rem' }}>
                                <i className="far fa-file-alt" style={{ color:'#1d4ed8' }}></i>
                                <span style={{ fontSize:'0.85rem', fontWeight:600, color:'#1d4ed8', flex:1 }}>Showing patients enrolled in: <strong>{selectedProgram.title}</strong></span>
                                <button onClick={() => setSelectedProgramId(null)} style={{ background:'none', border:'none', cursor:'pointer', color:'#1d4ed8', fontWeight:700, fontSize:'0.82rem', padding:'0.2rem 0.5rem' }}>✕ Clear Filter</button>
                            </div>
                        )}

                        {/* Summary */}
                        <div className="th-pat-stats">
                            <div className="th-stat-card">
                                <div className="th-stat-top"><span>Total Patients</span><i className="fas fa-user-friends th-icon-blue"></i></div>
                                <h2>{patients.length}</h2>
                            </div>
                            <div className="th-stat-card">
                                <div className="th-stat-top"><span>With Programs</span><i className="fas fa-chart-line th-icon-green"></i></div>
                                <h2>{patientsWithProgram.length}</h2>
                            </div>
                            <div className="th-stat-card">
                                <div className="th-stat-top"><span>No Program</span><i className="fas fa-exclamation-circle th-icon-orange"></i></div>
                                <h2>{patients.length - patientsWithProgram.length}</h2>
                            </div>
                        </div>

                        {/* Search + new patient */}
                        <div className="th-pat-toolbar">
                            <div className="th-pat-search-wrap">
                                <input
                                    className="th-pat-search"
                                    type="text"
                                    placeholder="Search patients by name or email..."
                                    value={patientSearch}
                                    onChange={e => setPatientSearch(e.target.value)}
                                />
                            </div>
                            <button className="th-btn-green-solid" onClick={() => { setNewPatientForm({ fname: "", email: "", password: "" }); setNewPatientError(""); setShowNewPatientModal(true); }}>
                                <i className="fas fa-user-plus"></i> New Patient
                            </button>
                        </div>

                        {/* Patient list */}
                        <div className="th-pat-list">
                            {patientsWithStatus.length === 0 ? (
                                <div className="th-empty-full"><i className="fas fa-user-friends"></i><p>No patients found.</p></div>
                            ) : (
                                patientsWithStatus.map(p => {
                                    // Restore persistent row colors based on program status
                                    const rowStyle = p.hasProgram
                                        ? { backgroundColor: '#f0fdf4', borderColor: '#bbf7d0' } // Hint of Green
                                        : { backgroundColor: '#fffbeb', borderColor: '#fde68a' }; // Hint of Orange

                                    return (
                                        <div 
                                            key={p.id} 
                                            className="th-card th-pat-row th-pat-row-interactive" 
                                            style={rowStyle}
                                            onClick={() => openViewPatient(p)}
                                        >
                                            <div className="th-pat-info">
                                                <div className="th-pat-avatar" style={{ background: avatarColor(p.fname) }}>
                                                    {(p.fname || '?')[0].toUpperCase()}
                                                </div>
                                                <div>
                                                    <strong>{p.fname || 'Unknown'}</strong>
                                                    <span>{p.email}</span>
                                                </div>
                                            </div>
                                        </div>
                                    );
                                })
                            )}
                        </div>
                    </section>
                )}

                {/* ══════════════════════════ APPOINTMENTS */}
                {activeTab === 'appointments' && (
                    <section className="th-content">
                        <button className="th-btn-dark th-create-btn" onClick={() => {
                            setApptForm({ patient_id: '', appointment_date: '', appointment_time: '', appointment_type: 'Therapy Session', notes: '' });
                            setApptSuccess(false);
                            setApptError('');
                            setApptPaymentMethod('cash');
                            setApptBookedPayment(null);
                            setApptBlockedTimes([]);
                            setApptExistingAppts([]);
                            setShowApptModal(true);
                        }}>
                            <i className="fas fa-plus"></i> Book Appointment
                        </button>

                        {/* Summary */}
                        <div className="th-appt-stats">
                            <div className="th-stat-card">
                                <div className="th-stat-top"><span>Today</span><i className="fas fa-calendar-day th-icon-blue"></i></div>
                                <h2>{todayAppts.length}</h2>
                            </div>
                            <div className="th-stat-card">
                                <div className="th-stat-top"><span>This Week</span><i className="far fa-calendar th-icon-green"></i></div>
                                <h2>{thisWeekAppts.length}</h2>
                            </div>
                            <div className="th-stat-card">
                                <div className="th-stat-top"><span>Upcoming</span><i className="far fa-clock th-icon-purple"></i></div>
                                <h2>{upcomingAppts.length}</h2>
                            </div>
                            <div className="th-stat-card">
                                <div className="th-stat-top"><span>Completed</span><i className="fas fa-check-circle th-icon-green"></i></div>
                                <h2>{completedAppts.length}</h2>
                            </div>
                        </div>

                        {/* Appointments table */}
                        <div className="th-card">
                            <div className="th-table-header"><h3>All Appointments</h3></div>
                            <div className="th-table-wrap">
                                <table className="th-table">
                                    <thead>
                                        <tr>
                                            <th>PATIENT</th>
                                            <th>DATE</th>
                                            <th>TIME</th>
                                            <th>TYPE</th>
                                            <th>STATUS</th>
                                            <th className="th-col-right">ACTIONS</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {appointments.length === 0 ? (
                                            <tr><td colSpan={6} className="th-table-empty">No appointments scheduled.</td></tr>
                                        ) : (
                                            appointments.map(a => (
                                                <tr key={a.id}>
                                                    <td>{patientName(a.patient_id)}</td>
                                                    <td>{a.appointment_date}</td>
                                                    <td>{a.appointment_time?.slice(0,5) || '—'}</td>
                                                    <td>{a.type || '—'}</td>
                                                    <td><span className={statusBadgeClass(a.status)}>{a.status || 'scheduled'}</span></td>
                                                    <td className="th-col-right">
                                                        {a.status !== 'completed' && a.status !== 'cancelled' && (
                                                            <>
                                                                <button className="th-btn-green-solid" onClick={() => handleCompleteAppt(a.id)}>Complete</button>
                                                                <button className="th-btn-red" style={{ marginLeft: '6px' }} onClick={() => handleCancelAppt(a.id)}>Cancel</button>
                                                            </>
                                                        )}
                                                    </td>
                                                </tr>
                                            ))
                                        )}
                                    </tbody>
                                </table>
                            </div>
                        </div>
                    </section>
                )}
            </main>

            {/* ══════════════════════════ CREATE / EDIT PROGRAM MODAL */}
            
            {/* NEW PATIENT MODAL */}
            {showNewPatientModal && (
                <div className="th-modal-overlay" onClick={() => setShowNewPatientModal(false)}>
                    <div className="th-modal" onClick={e => e.stopPropagation()}>
                        <div className="th-modal-header">
                            <h3>Add New Patient</h3>
                            <button className="th-modal-close" onClick={() => setShowNewPatientModal(false)}>&times;</button>
                        </div>
                        <div className="th-modal-body">
                            {newPatientError && (
                                <div style={{ background: "#fef2f2", border: "1px solid #fca5a5", color: "#dc2626", borderRadius: "8px", padding: "0.6rem 0.9rem", fontSize: "0.82rem", fontWeight: 500 }}>
                                    {newPatientError}
                                </div>
                            )}
                            <div className="th-form-group">
                                <label>Full Name</label>
                                <input
                                    type="text"
                                    placeholder="e.g. Juan dela Cruz"
                                    value={newPatientForm.fname}
                                    onChange={e => setNewPatientForm(f => ({ ...f, fname: e.target.value }))}
                                />
                            </div>
                            <div className="th-form-group">
                                <label>Email Address</label>
                                <input
                                    type="email"
                                    placeholder="patient@email.com"
                                    value={newPatientForm.email}
                                    onChange={e => setNewPatientForm(f => ({ ...f, email: e.target.value }))}
                                />
                            </div>
                            <div className="th-form-group">
                                <label>Password</label>
                                <input
                                    type="password"
                                    placeholder="Set a password for the patient"
                                    value={newPatientForm.password}
                                    onChange={e => setNewPatientForm(f => ({ ...f, password: e.target.value }))}
                                />
                            </div>
                        </div>
                        <div className="th-modal-footer">
                            <button className="th-btn-cancel" onClick={() => setShowNewPatientModal(false)}>Cancel</button>
                            <button className="th-btn-green-solid" onClick={handleAddNewPatient} disabled={newPatientLoading}>
                                {newPatientLoading ? "Adding..." : "Add Patient"}
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {showProgramModal && (
                <div className="th-modal-overlay" onClick={() => setShowProgramModal(false)}>
                    <div className="th-modal" style={{ maxWidth: 560, maxHeight: '90vh', display: 'flex', flexDirection: 'column' }} onClick={e => e.stopPropagation()}>
                        <div className="th-modal-header">
                            <h3>{editProgram ? 'Edit Program' : 'Create New Program'}</h3>
                            <button className="th-modal-close" onClick={() => setShowProgramModal(false)}>&times;</button>
                        </div>
                        <div className="th-modal-body" style={{ overflowY: 'auto', flex: 1 }}>
                            {/* Program Title */}
                            <div className="th-form-group">
                                <label>Program Title</label>
                                <input type="text" placeholder="e.g. Knee Rehabilitation"
                                    value={programForm.title}
                                    onChange={e => setProgramForm(f => ({ ...f, title: e.target.value }))} />
                            </div>
                            {/* Description textarea */}
                            <div className="th-form-group">
                                <label>Description</label>
                                <textarea placeholder="Program description..."
                                    rows={3}
                                    value={programForm.description}
                                    onChange={e => setProgramForm(f => ({ ...f, description: e.target.value }))} />
                            </div>
                            {/* Duration */}
                            <div className="th-form-group">
                                <label>Duration (weeks)</label>
                                <input type="number" placeholder="e.g. 4"
                                    value={programForm.duration_weeks}
                                    onChange={e => setProgramForm(f => ({ ...f, duration_weeks: e.target.value }))} />
                            </div>
                            {/* Assign to patients — multi-select checkboxes */}
                            {!editProgram && (
                                <div className="th-form-group">
                                    <label>Assign to Patients <span style={{ fontWeight:400, color:'#94a3b8' }}>(optional — select multiple)</span></label>
                                    <div style={{ border:'1.5px solid #e2e8f0', borderRadius:8, maxHeight:160, overflowY:'auto', background:'#fff' }}>
                                        {patients.length === 0 ? (
                                            <p style={{ padding:'0.85rem 1rem', color:'#94a3b8', fontSize:'0.82rem' }}>No patients available.</p>
                                        ) : (
                                            patients.map(p => {
                                                const checked = programAssignPatients.includes(String(p.id));
                                                return (
                                                    <div key={p.id} style={{ display:'flex', alignItems:'center', gap:'0.75rem', padding:'0.55rem 0.85rem', borderBottom:'1px solid #f1f5f9', cursor:'pointer' }}
                                                        onClick={() => setProgramAssignPatients(prev =>
                                                            prev.includes(String(p.id))
                                                                ? prev.filter(id => id !== String(p.id))
                                                                : [...prev, String(p.id)]
                                                        )}>
                                                        <input type="checkbox" checked={checked} readOnly
                                                            style={{ width:15, height:15, accentColor:'#22c55e', flexShrink:0, cursor:'pointer' }} />
                                                        <span style={{ fontSize:'0.85rem', fontWeight:500, color:'#0f172a' }}>{p.fname}</span>
                                                    </div>
                                                );
                                            })
                                        )}
                                    </div>
                                    {programAssignPatients.length > 0 && (
                                        <p style={{ fontSize:'0.75rem', color:'#22c55e', fontWeight:600, marginTop:'0.35rem' }}>
                                            {programAssignPatients.length} patient{programAssignPatients.length > 1 ? 's' : ''} selected
                                        </p>
                                    )}
                                </div>
                            )}
                            {/* Select Exercises */}
                            {!editProgram && (
                                <div className="th-form-group">
                                    <label>Select Exercises</label>
                                    <div style={{ border:'1.5px solid #e2e8f0', borderRadius:8, maxHeight:260, overflowY:'auto', background:'#fff' }}>
                                        {videoLibrary.length === 0 ? (
                                            <p style={{ padding:'1rem', color:'#94a3b8', fontSize:'0.82rem' }}>Loading exercises...</p>
                                        ) : (
                                            videoLibrary.map(ex => (
                                                <div key={ex.id} style={{ display:'flex', alignItems:'center', gap:'0.75rem', padding:'0.6rem 0.85rem', borderBottom:'1px solid #f1f5f9' }}>
                                                    <input
                                                        type="checkbox"
                                                        id={`ex-${ex.id}`}
                                                        checked={!!selectedExercises[ex.id]}
                                                        onChange={() => toggleExercise(ex.id)}
                                                        style={{ width:16, height:16, accentColor:'#22c55e', flexShrink:0, cursor:'pointer' }}
                                                    />
                                                    <label htmlFor={`ex-${ex.id}`} style={{ flex:1, fontSize:'0.85rem', fontWeight:500, color:'#0f172a', cursor:'pointer' }}>{ex.title}</label>
                                                    {selectedExercises[ex.id] && (
                                                        <>
                                                            <input
                                                                type="number" min="1"
                                                                value={selectedExercises[ex.id].sets}
                                                                onChange={e => updateExercise(ex.id, 'sets', e.target.value)}
                                                                style={{ width:52, padding:'0.3rem 0.4rem', border:'1.5px solid #e2e8f0', borderRadius:6, fontSize:'0.82rem', textAlign:'center' }}
                                                                title="Sets"
                                                            />
                                                            <input
                                                                type="number" min="1"
                                                                value={selectedExercises[ex.id].reps}
                                                                onChange={e => updateExercise(ex.id, 'reps', e.target.value)}
                                                                style={{ width:52, padding:'0.3rem 0.4rem', border:'1.5px solid #e2e8f0', borderRadius:6, fontSize:'0.82rem', textAlign:'center' }}
                                                                title="Reps"
                                                            />
                                                        </>
                                                    )}
                                                    {!selectedExercises[ex.id] && (
                                                        <>
                                                            <span style={{ width:52, textAlign:'center', fontSize:'0.82rem', color:'#cbd5e1' }}>1</span>
                                                            <span style={{ width:52, textAlign:'center', fontSize:'0.82rem', color:'#cbd5e1' }}>15</span>
                                                        </>
                                                    )}
                                                </div>
                                            ))
                                        )}
                                    </div>
                                </div>
                            )}
                        </div>
                        {/* Full-width Create Program button */}
                        <div style={{ padding:'1.25rem 1.5rem', borderTop:'1px solid #e2e8f0' }}>
                            <button
                                onClick={handleSaveProgram}
                                disabled={programSaving || !programForm.title}
                                style={{ width:'100%', padding:'0.85rem', background: programForm.title ? '#3b82f6' : '#94a3b8', color:'#fff', border:'none', borderRadius:10, fontFamily:'inherit', fontSize:'0.95rem', fontWeight:700, cursor: programForm.title ? 'pointer' : 'not-allowed', transition:'background 0.15s' }}
                            >
                                {programSaving ? 'Saving...' : (editProgram ? 'Save Changes' : 'Create Program')}
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* ══════════════════════════ CREATE APPOINTMENT MODAL */}
            {showApptModal && (
                <div className="th-modal-overlay" onClick={() => { setShowApptModal(false); setApptSuccess(false); setApptError(''); }}>
                    <div className="th-modal" style={{ maxWidth: 520, maxHeight: '92vh', display: 'flex', flexDirection: 'column' }} onClick={e => e.stopPropagation()}>
                        {apptSuccess ? (
                            <>
                                <div className="th-modal-header">
                                    <h3>Appointment Created</h3>
                                    <button className="th-modal-close" onClick={() => { setShowApptModal(false); setApptSuccess(false); }}>&times;</button>
                                </div>
                                <div className="th-modal-body" style={{ gap: '1rem' }}>
                                    {/* Success icon */}
                                    <div style={{ textAlign:'center', padding:'0.5rem 0 0.25rem' }}>
                                        <div style={{ width:64, height:64, borderRadius:'50%', background:'#dcfce7', display:'flex', alignItems:'center', justifyContent:'center', margin:'0 auto 0.75rem' }}>
                                            <i className="fas fa-check" style={{ color:'#16a34a', fontSize:'1.5rem' }}></i>
                                        </div>
                                        <h4 style={{ fontWeight:700, fontSize:'1rem', marginBottom:'0.25rem' }}>Appointment Scheduled!</h4>
                                        <p style={{ fontSize:'0.85rem', color:'#64748b' }}>
                                            Appointment for <strong>{lastApptPatient}</strong> has been created and a payment record has been generated.
                                        </p>
                                    </div>

                                    {/* Payment summary card */}
                                    {apptBookedPayment && (
                                        <div style={{ background:'#fffbeb', border:'1.5px solid #fde68a', borderRadius:'12px', padding:'1rem 1.1rem' }}>
                                            <p style={{ fontSize:'0.72rem', fontWeight:700, color:'#92400e', textTransform:'uppercase', letterSpacing:'0.05em', marginBottom:'0.75rem' }}>
                                                Payment Record Created
                                            </p>
                                            <div style={{ display:'flex', flexDirection:'column', gap:'0.45rem' }}>
                                                <div style={{ display:'flex', justifyContent:'space-between', fontSize:'0.84rem' }}>
                                                    <span style={{ color:'#64748b' }}>Invoice</span>
                                                    <strong style={{ color:'#0f172a' }}>{apptBookedPayment.invoice_id || '—'}</strong>
                                                </div>
                                                <div style={{ display:'flex', justifyContent:'space-between', fontSize:'0.84rem' }}>
                                                    <span style={{ color:'#64748b' }}>Amount</span>
                                                    <strong style={{ color:'#0f172a' }}>₱{parseFloat(apptBookedPayment.amount || 0).toFixed(2)}</strong>
                                                </div>
                                                <div style={{ display:'flex', justifyContent:'space-between', fontSize:'0.84rem' }}>
                                                    <span style={{ color:'#64748b' }}>Method</span>
                                                    <span style={{ textTransform:'capitalize', color:'#0f172a' }}>{apptBookedPayment.payment_method}</span>
                                                </div>
                                                <div style={{ display:'flex', justifyContent:'space-between', fontSize:'0.84rem' }}>
                                                    <span style={{ color:'#64748b' }}>Due Date</span>
                                                    <span style={{ color:'#0f172a' }}>{apptBookedPayment.due_date || '—'}</span>
                                                </div>
                                                <div style={{ display:'flex', justifyContent:'space-between', fontSize:'0.84rem', paddingTop:'0.35rem', borderTop:'1px solid #fde68a' }}>
                                                    <span style={{ color:'#64748b' }}>Status</span>
                                                    <span style={{ background:'#fef3c7', color:'#b45309', padding:'0.15rem 0.65rem', borderRadius:'20px', fontSize:'0.73rem', fontWeight:700 }}>
                                                        ⏳ Unpaid
                                                    </span>
                                                </div>
                                            </div>
                                        </div>
                                    )}
                                </div>
                                <div className="th-modal-footer" style={{ justifyContent:'space-between' }}>
                                    <button className="th-btn-cancel" onClick={() => { setShowApptModal(false); setApptSuccess(false); }}>Close</button>
                                    <button className="th-btn-dark" onClick={() => { setShowApptModal(false); setApptSuccess(false); setActiveTab('appointments'); }}>Go to Schedule</button>
                                </div>
                            </>
                        ) : (
                            <>
                                <div className="th-modal-header">
                                    <h3>Book Appointment</h3>
                                    <button className="th-modal-close" onClick={() => { setShowApptModal(false); setApptError(''); }}>&times;</button>
                                </div>
                                <div className="th-modal-body" style={{ overflowY: 'auto', flex: 1 }}>

                                    {/* Patient selector */}
                                    <div className="th-form-group">
                                        <label>Patient</label>
                                        <select value={apptForm.patient_id} onChange={e => setApptForm(f => ({ ...f, patient_id: e.target.value }))}>
                                            <option value="">Select patient...</option>
                                            {patients.map(p => <option key={p.id} value={p.id}>{p.fname}</option>)}
                                        </select>
                                    </div>

                                    {/* Date picker */}
                                    <div className="th-form-group">
                                        <label>Appointment Date</label>
                                        <input type="date"
                                            min={new Date().toISOString().slice(0,10)}
                                            value={apptForm.appointment_date}
                                            onChange={e => {
                                                const d = e.target.value;
                                                setApptForm(f => ({ ...f, appointment_date: d, appointment_time: '' }));
                                                if (d) loadApptSlots(d);
                                            }} />
                                    </div>

                                    {/* Time slot grid */}
                                    {apptForm.appointment_date && (
                                        <div className="th-form-group">
                                            <label style={{ display:'flex', alignItems:'center', gap:'0.5rem' }}>
                                                Select Time
                                                {apptLoadingSlots && <span style={{ fontWeight:400, fontSize:'0.72rem', color:'#94a3b8' }}>checking availability…</span>}
                                            </label>
                                            <div style={{ display:'grid', gridTemplateColumns:'repeat(3,1fr)', gap:'0.45rem', maxHeight:220, overflowY:'auto', paddingRight:2 }}>
                                                {buildApptTimeSlots().map(({ slot, isPast, isBlocked, isBooked, disabled }) => {
                                                    const isSelected = apptForm.appointment_time === slot;
                                                    return (
                                                        <button key={slot}
                                                            disabled={disabled}
                                                            onClick={() => !disabled && setApptForm(f => ({ ...f, appointment_time: slot }))}
                                                            style={{
                                                                padding: '0.5rem 0.35rem',
                                                                borderRadius: 8,
                                                                border: `1.5px solid ${isSelected ? '#22c55e' : isBlocked ? '#fca5a5' : '#e2e8f0'}`,
                                                                background: isSelected ? '#22c55e' : isBlocked ? '#fef2f2' : isPast ? '#f8fafc' : '#fff',
                                                                color: isSelected ? '#fff' : isBlocked ? '#ef4444' : isPast ? '#cbd5e1' : '#334155',
                                                                fontWeight: isSelected ? 700 : 500,
                                                                fontSize: '0.78rem',
                                                                cursor: disabled ? 'not-allowed' : 'pointer',
                                                                fontFamily: 'inherit',
                                                                display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2,
                                                                textDecoration: isPast ? 'line-through' : 'none',
                                                                opacity: isPast ? 0.5 : 1,
                                                                transition: 'all 0.12s',
                                                            }}
                                                            title={isPast ? 'Time has passed' : isBooked ? 'Already booked' : isBlocked ? 'Therapist unavailable' : ''}>
                                                            {fmtTime12(slot)}
                                                            {isBlocked && !isPast && (
                                                                <span style={{ fontSize:'0.58rem', fontWeight:700, textTransform:'uppercase', letterSpacing:'0.04em' }}>
                                                                    {isBooked ? 'Booked' : 'Blocked'}
                                                                </span>
                                                            )}
                                                        </button>
                                                    );
                                                })}
                                            </div>
                                        </div>
                                    )}

                                    {/* Type */}
                                    <div className="th-form-group">
                                        <label>Type</label>
                                        <select value={apptForm.appointment_type} onChange={e => setApptForm(f => ({ ...f, appointment_type: e.target.value }))}>
                                            <option>Therapy Session</option>
                                            <option>Evaluation</option>
                                            <option>Follow-up</option>
                                            <option>Consultation</option>
                                        </select>
                                    </div>

                                    {/* Notes */}
                                    <div className="th-form-group">
                                        <label>Notes <span style={{ fontWeight:400, color:'#94a3b8' }}>(optional)</span></label>
                                        <input type="text" placeholder="Any notes for this appointment..."
                                            value={apptForm.notes}
                                            onChange={e => setApptForm(f => ({ ...f, notes: e.target.value }))} />
                                    </div>

                                    {/* ── Payment Method ── */}
                                    <div className="th-form-group">
                                        <label>Payment Method</label>
                                        <div style={{ display:'flex', gap:'0.6rem' }}>
                                            {[
                                                { value: 'cash',   label: '💵 Cash'   },
                                                { value: 'paypal', label: '💳 PayPal' },
                                            ].map(opt => (
                                                <button key={opt.value}
                                                    onClick={() => setApptPaymentMethod(opt.value)}
                                                    style={{
                                                        flex: 1, padding:'0.6rem 0.5rem',
                                                        borderRadius: 8,
                                                        border: `1.5px solid ${apptPaymentMethod === opt.value ? '#22c55e' : '#e2e8f0'}`,
                                                        background: apptPaymentMethod === opt.value ? '#f0fdf4' : '#fff',
                                                        color: apptPaymentMethod === opt.value ? '#16a34a' : '#475569',
                                                        fontWeight: apptPaymentMethod === opt.value ? 700 : 500,
                                                        fontSize: '0.84rem',
                                                        cursor: 'pointer',
                                                        fontFamily: 'inherit',
                                                        transition: 'all 0.15s',
                                                    }}>
                                                    {opt.label}
                                                </button>
                                            ))}
                                        </div>
                                        {/* Callout explaining due date behaviour */}
                                        <div style={{ marginTop:'0.6rem', padding:'0.6rem 0.85rem', borderRadius:8, background: apptPaymentMethod === 'cash' ? '#fffbeb' : '#eff6ff', border:`1px solid ${apptPaymentMethod === 'cash' ? '#fde68a' : '#bfdbfe'}` }}>
                                            <p style={{ fontSize:'0.75rem', color: apptPaymentMethod === 'cash' ? '#92400e' : '#1e40af', lineHeight:1.5 }}>
                                                {apptPaymentMethod === 'cash'
                                                    ? <><strong>Cash:</strong> A payment record of <strong>₱{200}.00</strong> will be created with <em>Unpaid</em> status. Patient pays on appointment day.</>
                                                    : <><strong>PayPal:</strong> A payment record of <strong>₱{200}.00</strong> will be created with <em>Unpaid</em> status. Due date is set to the day before the appointment.</>
                                                }
                                            </p>
                                        </div>
                                    </div>

                                    {/* Error */}
                                    {apptError && (
                                        <div style={{ background:'#fef2f2', border:'1px solid #fca5a5', color:'#dc2626', borderRadius:8, padding:'0.6rem 0.9rem', fontSize:'0.82rem', fontWeight:500 }}>
                                            {apptError}
                                        </div>
                                    )}
                                </div>
                                <div className="th-modal-footer">
                                    <button className="th-btn-cancel" onClick={() => { setShowApptModal(false); setApptError(''); }}>Cancel</button>
                                    <button className="th-btn-dark" onClick={handleSaveAppt}>
                                        <i className="fas fa-calendar-check" style={{ marginRight:'0.4rem' }}></i>
                                        Save Appointment
                                    </button>
                                </div>
                            </>
                        )}
                    </div>
                </div>
            )}

            {/* ══════════════════════════ VIEW PATIENT MODAL */}
            {showViewPatient && viewPatient && (
                <div className="th-modal-overlay" onClick={() => setShowViewPatient(false)}>
                    <div className="th-modal" onClick={e => e.stopPropagation()}>
                        <div className="th-modal-header">
                            <h3>Patient Profile</h3>
                            <button className="th-modal-close" onClick={() => setShowViewPatient(false)}>&times;</button>
                        </div>
                        <div className="th-modal-body">
                            {/* Patient info */}
                            <div style={{ display:'flex', alignItems:'center', gap:'1rem', padding:'0.5rem 0' }}>
                                <div style={{ width:56, height:56, borderRadius:'50%', background: avatarColor(viewPatient.fname), color:'#fff', display:'flex', alignItems:'center', justifyContent:'center', fontSize:'1.3rem', fontWeight:700, flexShrink:0 }}>
                                    {(viewPatient.fname || '?')[0].toUpperCase()}
                                </div>
                                <div>
                                    <strong style={{ fontSize:'1rem', fontWeight:700, display:'block' }}>{viewPatient.fname || 'Unknown'}</strong>
                                    <span style={{ fontSize:'0.82rem', color:'#64748b' }}>{viewPatient.email}</span>
                                </div>
                            </div>

                            {/* Enrolled Programs — read-only */}
                            <div style={{ borderTop:'1px solid #e2e8f0', paddingTop:'1.25rem' }}>
                                <label style={{ fontSize:'0.72rem', fontWeight:700, color:'#475569', textTransform:'uppercase', letterSpacing:'0.05em', display:'block', marginBottom:'0.75rem' }}>
                                    ENROLLED PROGRAM(S)
                                </label>
                                {(() => {
                                    const enrolled = programPatients
                                        .filter(pp => String(pp.patient_id) === String(viewPatient.id))
                                        .map(pp => programs.find(pr => pr.id === pp.program_id))
                                        .filter(Boolean);
                                    return enrolled.length === 0 ? (
                                        <div style={{ display:'flex', alignItems:'center', gap:'0.6rem', padding:'0.75rem 1rem', background:'#f8fafc', border:'1.5px solid #e2e8f0', borderRadius:'8px' }}>
                                            <i className="fas fa-minus-circle" style={{ color:'#94a3b8', fontSize:'0.85rem' }}></i>
                                            <span style={{ fontSize:'0.85rem', color:'#94a3b8', fontStyle:'italic' }}>No program assigned yet</span>
                                        </div>
                                    ) : (
                                        <div style={{ display:'flex', flexDirection:'column', gap:'0.5rem' }}>
                                            {enrolled.map(pr => (
                                                <div key={pr.id} style={{ display:'flex', alignItems:'center', gap:'0.75rem', padding:'0.75rem 1rem', background:'#f0fdf4', border:'1.5px solid #bbf7d0', borderRadius:'8px' }}>
                                                    <i className="fas fa-check-circle" style={{ color:'#22c55e', fontSize:'0.9rem', flexShrink:0 }}></i>
                                                    <div style={{ flex:1 }}>
                                                        <strong style={{ fontSize:'0.88rem', color:'#0f172a', display:'block' }}>{pr.title}</strong>
                                                        {pr.duration && <span style={{ fontSize:'0.75rem', color:'#64748b' }}>{pr.duration}</span>}
                                                    </div>
                                                    <span style={{ fontSize:'0.72rem', fontWeight:700, background:'#dcfce7', color:'#166534', padding:'0.2rem 0.6rem', borderRadius:'20px' }}>Active</span>
                                                </div>
                                            ))}
                                        </div>
                                    );
                                })()}
                                <p style={{ fontSize:'0.72rem', color:'#94a3b8', marginTop:'0.6rem' }}>
                                    <i className="fas fa-info-circle"></i> To change the program, use the <strong>Programs</strong> tab.
                                </p>
                            </div>

                            {/* Quick actions */}
                            <div style={{ display:'flex', gap:'0.75rem', paddingTop:'0.25rem' }}>
                                <button className="th-btn-green-solid" style={{ flex:1, justifyContent:'center' }}
                                    onClick={() => { setShowViewPatient(false); openScheduleForPatient(viewPatient.id); }}>
                                    <i className="far fa-calendar-alt"></i> Schedule Appointment
                                </button>
                            </div>
                        </div>
                        <div className="th-modal-footer">
                            <button className="th-btn-dark" onClick={() => setShowViewPatient(false)}>Close</button>
                        </div>
                    </div>
                </div>
            )}
            {/* ══════════════════════════ VIEW PROGRAM MODAL (read-only) */}
            {showViewProgram && (
                <div className="th-modal-overlay" onClick={() => setShowViewProgram(false)}>
                    <div className="th-modal" style={{ maxWidth:560, maxHeight:'88vh', display:'flex', flexDirection:'column' }} onClick={e => e.stopPropagation()}>
                        <div className="th-modal-header">
                            <h3>{viewProgramData?.program?.title || 'Program'}</h3>
                            <button className="th-modal-close" onClick={() => setShowViewProgram(false)}>&times;</button>
                        </div>
                        <div style={{ overflowY:'auto', flex:1, padding:'1.25rem 1.5rem', display:'flex', flexDirection:'column', gap:'1.25rem' }}>
                            {viewProgramLoading ? (
                                <p style={{ color:'#94a3b8', fontSize:'0.85rem' }}>Loading...</p>
                            ) : viewProgramData ? (
                                <>
                                    {/* Program meta */}
                                    {viewProgramData.program.description && (
                                        <p style={{ fontSize:'0.9rem', color:'#64748b', fontWeight:500 }}>{viewProgramData.program.description}</p>
                                    )}
                                    {viewProgramData.program.duration && (
                                        <p style={{ fontSize:'0.85rem', color:'#3b82f6', display:'flex', alignItems:'center', gap:'0.4rem', marginTop:'-0.75rem', fontWeight:600 }}>
                                            <i className="far fa-clock"></i>
                                            Duration: {viewProgramData.program.duration} {parseInt(viewProgramData.program.duration) === 1 ? 'week' : 'weeks'}
                                        </p>
                                    )}

                                    {/* Enrolled Patients */}
                                    <div>
                                        <h4 style={{ fontWeight:700, fontSize:'0.88rem', color:'#0f172a', marginBottom:'0.75rem', textTransform:'uppercase', letterSpacing:'0.04em' }}>
                                            Enrolled Patients ({viewProgramData.enrolledPatients?.length || 0})
                                        </h4>
                                        <div style={{ display:'flex', flexWrap:'wrap', gap:'0.5rem' }}>
                                            {viewProgramData.enrolledPatients?.length > 0 ? (
                                                viewProgramData.enrolledPatients.map(pat => (
                                                    <span key={pat.id} style={{ padding:'0.35rem 0.85rem', background:'#f1f5f9', border:'1px solid #e2e8f0', borderRadius:'20px', fontSize:'0.8rem', color:'#475569', fontWeight:500 }}>
                                                        {pat.fname}
                                                    </span>
                                                ))
                                            ) : (
                                                <p style={{ color:'#94a3b8', fontSize:'0.82rem', fontStyle:'italic' }}>No patients enrolled yet.</p>
                                            )}
                                        </div>
                                    </div>

                                    {/* Exercises list */}
                                    <div>
                                        <h4 style={{ fontWeight:700, fontSize:'1rem', marginBottom:'1rem' }}>
                                            Exercises ({viewProgramData.exercises.length})
                                        </h4>
                                        {viewProgramData.exercises.length === 0 ? (
                                            <p style={{ color:'#94a3b8', fontSize:'0.85rem' }}>No exercises added to this program yet.</p>
                                        ) : (
                                            <div style={{ display:'flex', flexDirection:'column', gap:'0' }}>
                                                {viewProgramData.exercises.map((ex, i) => (
                                                    <div key={ex.id} style={{ display:'flex', alignItems:'center', gap:'1rem', padding:'0.85rem 0', borderBottom:'1px solid #f1f5f9' }}>
                                                        <span style={{ fontSize:'0.9rem', color:'#334155', flex:1, fontWeight:500 }}>
                                                            {i + 1}. {ex.name || ex.title || 'Exercise'}
                                                        </span>
                                                        <div style={{ display:'flex', alignItems:'center', gap:'0.4rem', flexShrink:0 }}>
                                                            <span style={{ width:44, textAlign:'center', padding:'0.3rem 0.4rem', border:'1.5px solid #e2e8f0', borderRadius:6, fontSize:'0.82rem', fontWeight:600, background:'#f8fafc' }}>{ex.sets ?? ex.set_count ?? ex.sets_count ?? 1}</span>
                                                            <span style={{ fontSize:'0.78rem', color:'#94a3b8' }}>sets</span>
                                                            <span style={{ width:44, textAlign:'center', padding:'0.3rem 0.4rem', border:'1.5px solid #e2e8f0', borderRadius:6, fontSize:'0.82rem', fontWeight:600, background:'#f8fafc' }}>{ex.reps ?? ex.rep_count ?? ex.reps_count ?? 15}</span>
                                                            <span style={{ fontSize:'0.78rem', color:'#94a3b8' }}>reps</span>
                                                        </div>
                                                    </div>
                                                ))}
                                            </div>
                                        )}
                                    </div>
                                </>
                            ) : null}
                        </div>
                        <div style={{ padding:'1rem 1.5rem', borderTop:'1px solid #e2e8f0', display:'flex', justifyContent:'flex-end', gap:'0.75rem' }}>
                            <button className="th-btn-cancel" onClick={() => setShowViewProgram(false)}>Close</button>
                            <button className="th-btn-orange" onClick={() => { setShowViewProgram(false); openEditProgram(viewProgramData.program); }}>Edit Program</button>
                        </div>
                    </div>
                </div>
            )}
            {/* ══════════════════════════ EDIT PROGRAM MODAL */}
            {showEditProgramModal && (
                <div className="th-modal-overlay" onClick={() => setShowEditProgramModal(false)}>
                    <div className="th-modal" style={{ maxWidth:560, maxHeight:'92vh', display:'flex', flexDirection:'column' }} onClick={e => e.stopPropagation()}>
                        <div className="th-modal-header">
                            <h3>Edit Program</h3>
                            <button className="th-modal-close" onClick={() => setShowEditProgramModal(false)}>&times;</button>
                        </div>
                        <div style={{ overflowY:'auto', flex:1, padding:'1.25rem 1.5rem', display:'flex', flexDirection:'column', gap:'1rem' }}>
                            {/* Title */}
                            <div className="th-form-group">
                                <label>Title</label>
                                <input type="text"
                                    value={editProgramForm.title}
                                    onChange={e => setEditProgramForm(f => ({ ...f, title: e.target.value }))} />
                            </div>
                            {/* Description */}
                            <div className="th-form-group">
                                <label>Description</label>
                                <textarea rows={3}
                                    value={editProgramForm.description}
                                    onChange={e => setEditProgramForm(f => ({ ...f, description: e.target.value }))} />
                            </div>
                            {/* Duration */}
                            <div className="th-form-group">
                                <label>Duration (weeks)</label>
                                <input type="number"
                                    value={editProgramForm.duration_weeks}
                                    onChange={e => setEditProgramForm(f => ({ ...f, duration_weeks: e.target.value }))} />
                            </div>
                            {/* Enrolled Patients */}
                            <div className="th-form-group">
                                <label>Enrolled Patients</label>
                                <div style={{ border:'1.5px solid #e2e8f0', borderRadius:8, background:'#fff', overflow:'hidden', marginBottom:'0.5rem' }}>
                                    {editProgramEnrolled.length === 0 ? (
                                        <p style={{ padding:'0.85rem 1rem', color:'#94a3b8', fontSize:'0.82rem', fontStyle:'italic' }}>No patients enrolled yet.</p>
                                    ) : (
                                        editProgramEnrolled.map(pp => {
                                            const pat = patients.find(p => String(p.id) === String(pp.patient_id));
                                            return (
                                                <div key={pp.id} style={{ display:'flex', alignItems:'center', gap:'0.75rem', padding:'0.65rem 0.85rem', borderBottom:'1px solid #f1f5f9' }}>
                                                    <div style={{ width:32, height:32, borderRadius:'50%', background: avatarColor(pat?.fname || ''), color:'#fff', display:'flex', alignItems:'center', justifyContent:'center', fontSize:'0.75rem', fontWeight:700, flexShrink:0 }}>
                                                        {(pat?.fname || '?')[0].toUpperCase()}
                                                    </div>
                                                    <span style={{ flex:1, fontSize:'0.88rem', fontWeight:500, color:'#0f172a' }}>{pat?.fname || `Patient #${pp.patient_id}`}</span>
                                                    <span style={{ fontSize:'0.72rem', color:'#64748b' }}>{pat?.email || ''}</span>
                                                    <button onClick={() => handleUnenrollPatient(pp.id)}
                                                        style={{ padding:'0.25rem 0.65rem', background:'#fee2e2', color:'#dc2626', border:'none', borderRadius:6, fontSize:'0.75rem', fontWeight:700, cursor:'pointer', whiteSpace:'nowrap' }}>
                                                        Remove
                                                    </button>
                                                </div>
                                            );
                                        })
                                    )}
                                </div>
                                {/* Add patient dropdown */}
                                {patients.filter(p => !editProgramEnrolled.some(pp => String(pp.patient_id) === String(p.id))).length === 0 ? (
                                    <p style={{ fontSize:'0.78rem', color:'#94a3b8', fontStyle:'italic' }}>All assigned patients are already enrolled.</p>
                                ) : (
                                    <div style={{ display:'flex', gap:'0.5rem', alignItems:'center' }}>
                                        <select value={enrollPatientId} onChange={e => setEnrollPatientId(e.target.value)}
                                            style={{ flex:1, padding:'0.62rem 0.75rem', border:'1.5px solid #e2e8f0', borderRadius:8, fontFamily:'inherit', fontSize:'0.84rem', color:'#0f172a', background:'#fff', outline:'none' }}>
                                            <option value="">Select patient to enroll...</option>
                                            {patients
                                                .filter(p => !editProgramEnrolled.some(pp => String(pp.patient_id) === String(p.id)))
                                                .map(p => (
                                                    <option key={p.id} value={p.id}>{p.fname} — {p.email}</option>
                                                ))
                                            }
                                        </select>
                                        <button onClick={handleEnrollPatient} disabled={!enrollPatientId || enrollSaving}
                                            style={{ padding:'0.62rem 1rem', background: enrollPatientId ? '#22c55e' : '#94a3b8', color:'#fff', border:'none', borderRadius:8, fontWeight:700, fontSize:'0.84rem', cursor: enrollPatientId ? 'pointer' : 'not-allowed', whiteSpace:'nowrap', transition:'background 0.15s' }}>
                                            {enrollSaving ? '…' : '+ Enroll'}
                                        </button>
                                    </div>
                                )}
                            </div>
                            {/* Existing exercises */}
                            <div className="th-form-group">
                                <label>Exercises</label>
                                <div style={{ border:'1.5px solid #e2e8f0', borderRadius:8, background:'#fff', overflow:'hidden' }}>
                                    {editProgramExercises.length === 0 ? (
                                        <p style={{ padding:'0.85rem 1rem', color:'#94a3b8', fontSize:'0.82rem' }}>No exercises yet. Add one below.</p>
                                    ) : (
                                        editProgramExercises.map((ex, i) => (
                                            <div key={ex.id} style={{ display:'flex', alignItems:'center', gap:'0.5rem', padding:'0.65rem 0.85rem', borderBottom:'1px solid #f1f5f9' }}>
                                                <span style={{ flex:1, fontSize:'0.88rem', fontWeight:500, color:'#0f172a' }}>{i+1}. {ex.name}</span>
                                                <input type="number" min="1" value={ex.sets || 1}
                                                    onChange={e => setEditProgramExercises(prev => prev.map(r => r.id === ex.id ? { ...r, sets: parseInt(e.target.value)||1 } : r))}
                                                    style={{ width:46, padding:'0.3rem 0.35rem', border:'1.5px solid #e2e8f0', borderRadius:6, fontSize:'0.82rem', textAlign:'center' }}
                                                    title="Sets" />
                                                <span style={{ fontSize:'0.75rem', color:'#94a3b8' }}>s</span>
                                                <input type="number" min="1" value={ex.reps || 15}
                                                    onChange={e => setEditProgramExercises(prev => prev.map(r => r.id === ex.id ? { ...r, reps: parseInt(e.target.value)||1 } : r))}
                                                    style={{ width:46, padding:'0.3rem 0.35rem', border:'1.5px solid #e2e8f0', borderRadius:6, fontSize:'0.82rem', textAlign:'center' }}
                                                    title="Reps" />
                                                <span style={{ fontSize:'0.75rem', color:'#94a3b8' }}>r</span>
                                                <button onClick={() => handleSaveEditExercise(ex)}
                                                    style={{ padding:'0.3rem 0.7rem', background:'#3b82f6', color:'#fff', border:'none', borderRadius:6, fontSize:'0.78rem', fontWeight:700, cursor:'pointer' }}>
                                                    Save
                                                </button>
                                                <button onClick={() => handleRemoveEditExercise(ex.id)}
                                                    style={{ width:28, height:28, display:'flex', alignItems:'center', justifyContent:'center', background:'#fee2e2', border:'none', borderRadius:6, cursor:'pointer', color:'#dc2626', fontSize:'0.85rem' }}>
                                                    &times;
                                                </button>
                                            </div>
                                        ))
                                    )}
                                </div>
                            </div>
                            {/* Add exercise row */}
                            <div style={{ display:'flex', gap:'0.5rem', alignItems:'center' }}>
                                <select value={addExForm.exercise_id}
                                    onChange={e => setAddExForm(f => ({ ...f, exercise_id: e.target.value }))}
                                    style={{ flex:1, padding:'0.62rem 0.75rem', border:'1.5px solid #e2e8f0', borderRadius:8, fontFamily:'inherit', fontSize:'0.84rem', color:'#0f172a', background:'#fff', outline:'none' }}>
                                    <option value="">Select exercise...</option>
                                    {videoLibrary
                                        .filter(v => !editProgramExercises.some(e => e.video_id === v.id))
                                        .map(v => <option key={v.id} value={v.id}>{v.title}</option>)
                                    }
                                </select>
                                <input type="number" min="1" value={addExForm.sets}
                                    onChange={e => setAddExForm(f => ({ ...f, sets: parseInt(e.target.value)||1 }))}
                                    style={{ width:52, padding:'0.62rem 0.4rem', border:'1.5px solid #e2e8f0', borderRadius:8, fontSize:'0.84rem', textAlign:'center' }}
                                    title="Sets" />
                                <input type="number" min="1" value={addExForm.reps}
                                    onChange={e => setAddExForm(f => ({ ...f, reps: parseInt(e.target.value)||1 }))}
                                    style={{ width:52, padding:'0.62rem 0.4rem', border:'1.5px solid #e2e8f0', borderRadius:8, fontSize:'0.84rem', textAlign:'center' }}
                                    title="Reps" />
                                <button onClick={handleAddEditExercise}
                                    style={{ padding:'0.62rem 1rem', background:'#22c55e', color:'#fff', border:'none', borderRadius:8, fontWeight:700, fontSize:'0.84rem', cursor:'pointer', whiteSpace:'nowrap' }}>
                                    + Add
                                </button>
                            </div>
                        </div>
                        {/* Full-width Save Changes button */}
                        <div style={{ padding:'1.25rem 1.5rem', borderTop:'1px solid #e2e8f0' }}>
                            <button onClick={handleSaveEditProgram} disabled={editProgramSaving || !editProgramForm.title}
                                style={{ width:'100%', padding:'0.85rem', background: editProgramForm.title ? '#f59e0b' : '#94a3b8', color:'#fff', border:'none', borderRadius:10, fontFamily:'inherit', fontSize:'0.95rem', fontWeight:700, cursor: editProgramForm.title ? 'pointer' : 'not-allowed', transition:'background 0.15s' }}>
                                {editProgramSaving ? 'Saving...' : 'Save Changes'}
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}