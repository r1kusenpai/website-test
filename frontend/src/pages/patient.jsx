import React, { useState, useEffect, useRef } from 'react';
import { useAuth } from '../context/ZyntheraContext';
import '../css/patient.css';

// ── Supabase config ──────────────────────────────────────────────────────────
const SUPABASE_URL      = import.meta.env.VITE_SUPABASE_URL;
const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY;
const GEMINI_KEY        = import.meta.env.VITE_GEMINI_KEY;
const GEMINI_URL        = `https://generativelanguage.googleapis.com/v1beta/models/gemini-3-flash-preview:generateContent?key=${GEMINI_KEY}`;

const sbFetch = (path) =>
    fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
        headers: {
            apikey: SUPABASE_ANON_KEY,
            Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
            'Content-Type': 'application/json',
        },
    }).then(r => r.json());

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
        console.error(`[sbInsert:${table}] Error:`, json);
        return { data: null, error: json };
    }
    return { data: Array.isArray(json) ? json : [json], error: null };
};

// ── helpers ──────────────────────────────────────────────────────────────────
const timeAgo = (dateStr) => {
    if (!dateStr) return '';
    const diff = Math.floor((Date.now() - new Date(dateStr)) / 86400000);
    if (diff === 0) return 'Today';
    if (diff === 1) return 'Yesterday';
    return `${diff} days ago`;
};

const fmtDate = (dateStr) => {
    if (!dateStr) return '—';
    const d = new Date(dateStr);
    return `${String(d.getDate()).padStart(2,'0')}/${String(d.getMonth()+1).padStart(2,'0')}/${d.getFullYear()}`;
};

const shortId = (id) => {
    if (id === null || id === undefined) return '—';
    return String(id).substring(0, 8);
};

const APPOINTMENT_FEE = 200;

export default function Patient() {
    const { user, logout } = useAuth();

    // ── UI state ──────────────────────────────────────────────────────────────
    const [activeTab, setActiveTab] = useState('overview');
    const [viewAppt, setViewAppt] = useState(null);               // NEW
    const [viewApptTherapist, setViewApptTherapist] = useState(''); // NEW
    const [rescheduleAppt, setRescheduleAppt] = useState(null);
    const [reschDate, setReschDate]           = useState('');
    const [reschTime, setReschTime]           = useState('');
    const [reschError, setReschError]         = useState('');
    const [reschSaving, setReschSaving]       = useState(false);
    // ── data state ────────────────────────────────────────────────────────────
    const [appointments,    setAppointments]    = useState([]);
    const [sessions,        setSessions]        = useState([]);
    const [programs,        setPrograms]        = useState([]);
    const [payments,        setPayments]        = useState([]);
    const [progressRecords, setProgressRecords] = useState([]);
    const [loading,         setLoading]         = useState(true);

    // ── selected program index in Program tab ─────────────────────────────────
    const [selectedProgIdx, setSelectedProgIdx] = useState(0);

    // ── exercise modal state ──────────────────────────────────────────────────
    const [showExModal,    setShowExModal]    = useState(false);
    const [activeEx,       setActiveEx]       = useState(null);
    const [currentSet,     setCurrentSet]     = useState(1);
    const [setsCompleted,  setSetsCompleted]  = useState(0);
    const [exDone,         setExDone]         = useState(false);
    const [showConfirm,    setShowConfirm]    = useState(false);
    const [showPainModal,  setShowPainModal]  = useState(false);
    const [painLevel,      setPainLevel]      = useState(5);
    const [savingProgress, setSavingProgress] = useState(false);
    const [earnedAchievements, setEarnedAchievements] = useState([]);

    // ── booking wizard state ──────────────────────────────────────────────────
    const [showWizard,          setShowWizard]          = useState(false);
    const [wizStep,             setWizStep]             = useState(1);
    const [wizTherapist,        setWizTherapist]        = useState(null);
    const [wizDate,             setWizDate]             = useState('');
    const [wizTime,             setWizTime]             = useState('');
    const [wizNote,             setWizNote]             = useState('');
    const [wizError,            setWizError]            = useState('');
    const [wizSaving,           setWizSaving]           = useState(false);
    const [blockedTimes,        setBlockedTimes]        = useState([]);
    const [existingAppts,       setExistingAppts]       = useState([]); // <--- ADD THIS LINE
    const [loadingBlocked,      setLoadingBlocked]      = useState(false);
    const [assignedTherapists,  setAssignedTherapists]  = useState([]);
    // booking success state
    const [wizSuccess,          setWizSuccess]          = useState(false);
    const [bookedAppt,          setBookedAppt]          = useState(null);
    const [bookedPayment,       setBookedPayment]       = useState(null);
    const [wizPaymentMethod,    setWizPaymentMethod]    = useState('cash');

    // ── chat state ────────────────────────────────────────────────────────────
    const [messages, setMessages] = useState([
        { text: "Hello! I'm Zyn, your Zynthera AI Assistant. I can help with orthopedic and neurological rehabilitation questions. How can I assist you today?", sender: 'bot' }
    ]);
    const [chatInput, setChatInput] = useState('');
    const [isTyping,  setIsTyping]  = useState(false);
    const chatEndRef = useRef(null);

    const fullInitials = (user?.userName || 'P').split(' ').map(n => n[0]).join('').toUpperCase().substring(0, 2);
    const firstName    = user?.userName?.split(' ')[0] || 'Patient';

    const getGreeting = () => {
        const h = new Date().getHours();
        return h < 12 ? 'Good Morning' : h < 18 ? 'Good Afternoon' : 'Good Evening';
    };

    // ── fetch all patient data ────────────────────────────────────────────────
    useEffect(() => {
        if (!user?.id) return;
        const fetchAll = async () => {
            setLoading(true);
            try {
                const [appts, sess, assigns, pays, prog] = await Promise.all([
                    sbFetch(`appointments?patient_id=eq.${user.id}&select=*&order=appointment_date.asc`),
                    sbFetch(`session_logs?patient_id=eq.${user.id}&select=*&order=created_at.desc`),
                    sbFetch(`program_patients?patient_id=eq.${user.id}&select=*`),
                    sbFetch(`payments?patient_id=eq.${user.id}&select=*&order=created_at.desc`),
                    sbFetch(`progress?patient_id=eq.${user.id}&select=*`),
                ]);
                setAppointments(Array.isArray(appts) ? appts : []);
                setSessions    (Array.isArray(sess)  ? sess  : []);
                setPayments    (Array.isArray(pays)  ? pays  : []);
                setProgressRecords(Array.isArray(prog) ? prog : []);

                const assignList = Array.isArray(assigns) ? assigns : [];
                if (assignList.length > 0) {
                    const vids    = await sbFetch(`video_library?select=id,title,video_url`);
                    const vidList = Array.isArray(vids) ? vids : [];

                    const progResults = await Promise.all(assignList.map(async (a) => {
                        const [progArr, exs] = await Promise.all([
                            sbFetch(`programs?id=eq.${a.program_id}&select=*`),
                            sbFetch(`program_assigned_exercises?program_id=eq.${a.program_id}&select=*`),
                        ]);
                        const prog = Array.isArray(progArr) ? progArr[0] : null;
                        if (!prog) return null;

                        const enrichedExs = (Array.isArray(exs) ? exs : []).map(e => {
                            const vid = vidList.find(v => v.id === e.video_id);
                            return {
                                ...e,
                                name:      vid?.title     || e.name || null,
                                video_url: vid?.video_url || null,
                                sets: Number(e.sets ?? e.set_count ?? 0) || 1,
                                reps: Number(e.reps ?? e.rep_count ?? 0) || 15,
                            };
                        });
                        return { program: prog, exercises: enrichedExs };
                    }));

                    setPrograms(progResults.filter(Boolean));
                } else {
                    setPrograms([]);
                }
            } catch (e) {
                console.error(e);
            } finally {
                setLoading(false);
            }
        };
        fetchAll();
    }, [user]);

    useEffect(() => { chatEndRef.current?.scrollIntoView({ behavior: 'smooth' }); }, [messages, isTyping]);

    // ── derived values ────────────────────────────────────────────────────────
    const today = new Date().toISOString().slice(0, 10);
    
    // Filter out cancelled AND completed appointments, showing only what's truly upcoming
    const upcomingAppts = appointments.filter(a => 
        a.appointment_date >= today && 
        a.status !== 'cancelled' && 
        a.status !== 'completed'
    );

    const allExercises     = programs.flatMap(p => p.exercises);
    const allCompletedEx   = progressRecords.filter(p => p.status === true).length;
    const avgPain          = progressRecords.length > 0
        ? (progressRecords.reduce((s, p) => s + (parseFloat(p.pain_level) || 0), 0) / progressRecords.length).toFixed(1)
        : '0.0';

    const currentProg  = programs[selectedProgIdx] || null;
    const currentExs   = currentProg?.exercises || [];
    const totalEx      = currentExs.length;

    const completedEx  = currentExs.filter(ex =>
        progressRecords.some(
            p => String(p.exercise_id) === String(ex.id) && p.status === true
        )
    ).length;

    const totalAllEx   = allExercises.length;
    const goalProgress = totalAllEx > 0 ? Math.round((allCompletedEx / totalAllEx) * 100) : 0;

    const progProgress = (prog) => {
        const exIds = prog.exercises.map(e => e.id);
        const done  = progressRecords.filter(
            p => exIds.some(id => String(id) === String(p.exercise_id)) && p.status === true
        ).length;
        return exIds.length > 0 ? Math.round((done / exIds.length) * 100) : 0;
    };

    const completedSess = allCompletedEx;

    const totalPaid    = payments.filter(p => p.status === 'paid' || p.status === 'partially_paid').reduce((s, p) => s + (parseFloat(p.amount) || 0), 0);
    const totalPending = payments.filter(p => p.status === 'unpaid').reduce((s, p) => s + (parseFloat(p.amount) || 0), 0);

    // ── Exercise modal ────────────────────────────────────────────────────────
    const openExercise = (ex) => {
        setActiveEx(ex);

        // Find highest completed set for this specific exercise
        const exRecords = progressRecords.filter(p => String(p.exercise_id) === String(ex.id));
        const fullyDone = exRecords.some(p => p.status === true);

        if (fullyDone) {
            // Already completely finished
            setSetsCompleted(ex.sets);
            setCurrentSet(ex.sets);
            setExDone(true);
        } else {
            // Find max completed sets (if any) and resume from the next one
            const maxCompleted = exRecords.reduce((max, r) => Math.max(max, r.completed_sets || 0), 0);
            setSetsCompleted(maxCompleted);
            setCurrentSet(maxCompleted < ex.sets ? maxCompleted + 1 : ex.sets);
            setExDone(false);
        }

        setShowConfirm(false);
        setShowPainModal(false);
        setPainLevel(5);
        setShowExModal(true);
    };

    const requestCompleteSet = () => setShowConfirm(true);

    const handleConfirmSet = () => {
        setShowConfirm(false);
        const newCompleted = setsCompleted + 1;
        setSetsCompleted(newCompleted);

        if (newCompleted >= activeEx.sets) {
            setShowPainModal(true);
        } else {
            setCurrentSet(newCompleted + 1);
            sbInsert('progress', {
                patient_id:     user.id,
                program_id:     currentProg.program.id,
                exercise_id:    activeEx.id,
                completed_sets: newCompleted,
                completed_reps: activeEx.reps,
                pain_level:     0,
                status:         false,
                date_submitted: new Date().toISOString(),
            })
            .then(({ data: res }) => {
                // Instantly update local state so closing/reopening the modal remembers the progress!
                if (Array.isArray(res) && res[0]) {
                    setProgressRecords(prev => [res[0], ...prev]);
                }
            })
            .catch(console.error);
        }
    };

    // ── Achievement Logic ─────────────────────────────────────────────────────
    const checkAndAwardAchievements = async (patientId, exerciseId, exerciseName) => {
        try {
            // 1. Get total completed exercises (to check for "Complete Exercise" first-timer badge)
            // Note: We are querying the local state here to save API calls, since we just updated it!
            const allCompleted = progressRecords.filter(p => p.status === true).length + 1; // +1 for the one just submitted
            
            // 2. Get specific exercise completions (to check for Bronze/Silver/Gold/Diamond)
            const specificCompleted = progressRecords.filter(
                p => String(p.exercise_id) === String(exerciseId) && p.status === true
            ).length + 1; // +1 for the one just submitted

            const titlesToAward = [];

            // 3. Determine which badges they just unlocked
            if (allCompleted === 1) titlesToAward.push('Complete Exercise');
            if (specificCompleted === 1)  titlesToAward.push(`${exerciseName} (Bronze)`);
            if (specificCompleted === 3)  titlesToAward.push(`${exerciseName} (Silver)`);
            if (specificCompleted === 5)  titlesToAward.push(`${exerciseName} (Gold)`);
            if (specificCompleted === 10) titlesToAward.push(`${exerciseName} (Diamond)`);

            // If no new milestones were hit, exit early
            if (titlesToAward.length === 0) return [];

            // 4. Fetch the Achievement IDs from the DB for these specific titles
            // Format for Supabase: title=in.("Complete Exercise","Ankle Pumps (Bronze)")
            const titlesQuery = titlesToAward.map(t => `"${t}"`).join(',');
            const achievementsRef = await sbFetch(`achievements?title=in.(${encodeURIComponent(titlesQuery)})&select=*`);
            
            if (!Array.isArray(achievementsRef) || achievementsRef.length === 0) return [];

            // 5. Check which ones the patient ALREADY has (so we don't duplicate)
            const existingAchvs = await sbFetch(`patient_achievements?patient_id=eq.${patientId}&select=achievement_id`);
            const existingIds = new Set(Array.isArray(existingAchvs) ? existingAchvs.map(a => a.achievement_id) : []);

            const newlyEarned = [];

            // 6. Insert the new achievements into the join table
            for (const achv of achievementsRef) {
                if (!existingIds.has(achv.id)) {
                    await sbInsert('patient_achievements', {
                        patient_id: patientId,
                        achievement_id: achv.id
                    });
                    newlyEarned.push(achv);
                }
            }

            return newlyEarned;
        } catch (error) {
            console.error("Failed to check/award achievements:", error);
            return [];
        }
    };

    const handleSubmitPain = async () => {
        setSavingProgress(true);
        try {
            const { data: res } = await sbInsert('progress', {
                patient_id:     user.id,
                program_id:     currentProg.program.id,
                exercise_id:    activeEx.id,
                completed_sets: activeEx.sets,
                completed_reps: activeEx.reps,
                pain_level:     painLevel,
                status:         true,
                date_submitted: new Date().toISOString(),
            });
            if (Array.isArray(res) && res[0]) {
                setProgressRecords(prev => [res[0], ...prev]);
            }
            await sbInsert('session_logs', {
                patient_id:     user.id,
                exercise_id:    activeEx.id,
                sets_completed: activeEx.sets,
                reps_completed: activeEx.reps,
                pain_level:     painLevel,
                status:         'completed',
            }).then(({ data: r }) => {
                if (Array.isArray(r) && r[0]) setSessions(prev => [r[0], ...prev]);
            });

            // ── NEW: CHECK FOR ACHIEVEMENTS ───────────────────────────
            const newBadges = await checkAndAwardAchievements(user.id, activeEx.id, activeEx.name);
            if (newBadges.length > 0) {
                setEarnedAchievements(newBadges); // Triggers the popup
            }
            // ──────────────────────────────────────────────────────────

            setShowPainModal(false);
            setExDone(true);
        } catch (e) {
            console.error(e);
        } finally {
            setSavingProgress(false);
        }
    };

    const isExDone = (ex) =>
        progressRecords.some(
            p => String(p.exercise_id) === String(ex.id) && p.status === true
        );

    // ── chat ──────────────────────────────────────────────────────────────────
    const handleSendMessage = async (overrideText = null) => {
        const text = overrideText || chatInput.trim();
        if (!text) return;
        setChatInput('');
        setMessages(prev => [...prev, { text, sender: 'user' }]);
        setIsTyping(true);
        const prompt = `You are the Zynthera AI Assistant for a physical therapy app. Provide helpful, professional advice about orthopedic and neurological rehabilitation. Keep responses concise and friendly. User Question: ${text}`;
        try {
            const res  = await fetch(GEMINI_URL, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }] }),
            });
            if (!res.ok) {
                const errBody = await res.text();
                console.error('Gemini API error:', res.status, errBody);
                throw new Error(`Gemini API error ${res.status}`);
            }
            const data  = await res.json();
            const rawReply = data.candidates?.[0]?.content?.parts?.[0]?.text || "I received an empty response. Please try again.";
            const reply = rawReply.replace(/\*\*/g, '');
            setMessages(prev => [...prev, { text: reply, sender: 'bot' }]);
        } catch (e) {
            console.error('Chat send failed:', e);
            setMessages(prev => [...prev, { text: "Sorry, I encountered an error. Please try again.", sender: 'bot' }]);
        } finally {
            setIsTyping(false);
        }
    };

    const quickChips = ['Start exercises →', 'Pain trend →', 'Recovery tips →'];

    // ── booking wizard helpers ────────────────────────────────────────────────
    const AVATAR_COLORS_WIZ = ['#3b82f6','#8b5cf6','#10b981','#f59e0b','#ef4444','#ec4899','#14b8a6'];
    const avatarColorWiz = (str) => AVATAR_COLORS_WIZ[(str || '').charCodeAt(0) % AVATAR_COLORS_WIZ.length];

    const fmtTime12 = (t) => {
        if (!t) return '—';
        const [h, m] = t.split(':').map(Number);
        const period = h >= 12 ? 'PM' : 'AM';
        const h12    = h % 12 || 12;
        return `${h12}:${String(m).padStart(2,'0')} ${period}`;
    };

    const loadAssignedTherapists = async () => {
        try {
            const assigns = await sbFetch(`patient_therapist_assignments?patient_id=eq.${user.id}&select=*`);
            const assignList = Array.isArray(assigns) ? assigns : [];
            if (assignList.length === 0) { setAssignedTherapists([]); return; }
            const results = await Promise.all(
                assignList.map(a => sbFetch(`profiles?id=eq.${a.therapist_id}&select=id,fname,email`))
            );
            setAssignedTherapists(results.flat().filter(Boolean));
        } catch (e) { console.error(e); setAssignedTherapists([]); }
    };

    const loadBlockedTimes = async (therapistId, date) => {
        setLoadingBlocked(true);
        try {
            // Note: Added 'id' to the select query below
            const [blocked, appts] = await Promise.all([
                sbFetch(`blocked_time?therapist_id=eq.${therapistId}&blocked_date=eq.${date}&select=*`),
                sbFetch(`appointments?therapist_id=eq.${therapistId}&appointment_date=eq.${date}&status=neq.cancelled&select=id,appointment_time`)
            ]);
            setBlockedTimes(Array.isArray(blocked) ? blocked : []);
            setExistingAppts(Array.isArray(appts) ? appts : []);
        } catch (e) { 
            console.error(e); 
            setBlockedTimes([]); 
            setExistingAppts([]);
        } finally { 
            setLoadingBlocked(false); 
        }
    };

    // ── View Appointment Modal ────────────────────────────────────────────────
    const handleViewAppt = async (appt) => {
        setViewAppt(appt);
        setViewApptTherapist('Loading...');
        try {
            // Fetch the therapist's name using the therapist_id
            const res = await sbFetch(`profiles?id=eq.${appt.therapist_id}&select=fname`);
            if (Array.isArray(res) && res.length > 0) {
                setViewApptTherapist('Dr. ' + res[0].fname);
            } else {
                setViewApptTherapist('Therapist');
            }
        } catch (e) {
            setViewApptTherapist('Therapist');
        }
    };

    const openWizard = () => {
        setWizStep(1);
        setWizTherapist(null);
        setWizDate('');
        setWizTime('');
        setWizNote('');
        setWizError('');
        setWizSuccess(false);
        setBookedAppt(null);
        setBookedPayment(null);
        setBlockedTimes([]);
        setExistingAppts([]);
        setWizPaymentMethod('cash');
        loadAssignedTherapists();
        setShowWizard(true);
    };

    const closeWizard = () => {
        setShowWizard(false);
        setWizSuccess(false);
        setBookedAppt(null);
        setBookedPayment(null);
    };

    const wizSelectTherapist = (t) => {
        setWizTherapist(t);
        setWizDate('');
        setWizTime('');
        setBlockedTimes([]);
        setExistingAppts([]);
        setWizError('');
        setWizStep(2);
    };

    const wizHandleDateChange = async (date) => {
        setWizDate(date);
        setWizTime('');
        if (date && wizTherapist) await loadBlockedTimes(wizTherapist.id, date);
    };

    const wizNextToNote = () => {
        if (!wizDate) { setWizError('Please select a date.'); return; }
        if (!wizTime) { setWizError('Please select a time.'); return; }
        setWizError('');
        setWizStep(3);
    };

    const wizNextToPayment = () => {
        setWizError('');
        setWizStep(4);
    };

    // ── MAIN SUBMIT: creates appointment + payment in DB ──────────────────────
    const wizSubmit = async () => {
        setWizSaving(true);
        setWizError('');
        try {
            // 1. Insert Appointment
            const { data: apptData, error: apptError } = await sbInsert('appointments', {
                patient_id:       user.id,
                therapist_id:     wizTherapist.id,
                appointment_date: wizDate,
                appointment_time: wizTime + ':00',
                appointment_type: 'Therapy Session',
                notes:            wizNote || null,
                status:           'scheduled',
            });

            if (apptError || !apptData || !apptData[0]) {
                console.error('[Booking] Appointment insert failed:', apptError);
                setWizError('Failed to book appointment. Please try again.');
                setWizSaving(false);
                return;
            }

            const newAppt = apptData[0];

            // 2. Compute due_date based on payment method
            let dueDate = wizDate; // Default to appointment date for 'cash'
            
            if (wizPaymentMethod === 'paypal') {
                // If PayPal, set due date to one day before the appointment
                const apptDateObj = new Date(wizDate + 'T00:00:00');
                apptDateObj.setDate(apptDateObj.getDate() - 1);
                dueDate = apptDateObj.toISOString().slice(0, 10);
            }

            // 3. Insert Payment
            // - invoice_id: omitted — DB auto-generates a unique one via DEFAULT
            // - status: 'unpaid' matches DB CHECK constraint ('unpaid','paid','partially_paid','refunded','cancelled')
            // - payment_date: omitted (null) — only set when patient actually pays
            // - id: never sent — GENERATED ALWAYS AS IDENTITY
            const paymentBody = {
                patient_id:      user.id,
                therapist_id:    wizTherapist.id,
                appointment_id:  newAppt.id,
                amount:          APPOINTMENT_FEE,
                payment_method:  wizPaymentMethod,   // 'cash' | 'paypal'
                status:          'unpaid',
                due_date:        dueDate,
                notes:           'Therapy Session',
            };
            console.log('[Booking] Inserting payment:', paymentBody);

            const { data: payData, error: payError } = await sbInsert('payments', paymentBody);

            if (payError) {
                console.error('[Booking] Payment insert failed:', payError);
                // Appointment was created — still update UI but warn user
                setAppointments(prev =>
                    [...prev, newAppt].sort((a, b) => a.appointment_date.localeCompare(b.appointment_date))
                );
                setBookedAppt(newAppt);
                setBookedPayment(null);
                setWizError('Appointment booked, but payment record could not be saved. Please contact support.');
                setWizSuccess(true);
                return;
            }

            const newPayment = payData?.[0] || null;
            console.log('[Booking] Payment created:', newPayment);

            // 3. Update local state
            setAppointments(prev =>
                [...prev, newAppt].sort((a, b) => a.appointment_date.localeCompare(b.appointment_date))
            );
            if (newPayment) {
                setPayments(prev => [newPayment, ...prev]);
            }

            setBookedAppt(newAppt);
            setBookedPayment(newPayment);
            setWizSuccess(true);

        } catch (e) {
            console.error('[Booking] Unexpected error:', e);
            setWizError('An unexpected error occurred. Please try again.');
        } finally {
            setWizSaving(false);
        }
    };
// ── Pay Now Handler ───────────────────────────────────────────────────────
    // ── Payment success toast ─────────────────────────────────────────────────
    const [payToast, setPayToast] = React.useState(null); // { amount, invoice }

    const showPayToast = (payment) => {
        const amount  = parseFloat(payment.amount).toFixed(2);
        const invoice = payment.invoice_id || `INV-${String(payment.id).substring(0, 8)}`;

        // Format today's date as "May 16, 2026"
        const now = new Date();
        const monthNames = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
        const paidDate = `${monthNames[now.getMonth()]} ${now.getDate()}, ${now.getFullYear()}`;

        // 1. Show bottom toast with date instead of invoice
        setPayToast({ amount, date: paidDate });
        setTimeout(() => setPayToast(null), 4500);

        // 2. Push a success entry into the notification panel — stays permanently until dismissed
        const notifId = `paid-success-${payment.id}`;
        const newNotif = {
            id: notifId,
            icon: 'fas fa-check-circle',
            color: '#16a34a',
            bg: '#dcfce7',
            title: `Payment Successful! ₱${amount}`,
            sub: `${invoice} · Paid on ${paidDate}`,
            type: 'success',
            dismissible: true,
            sortDate: new Date(),
        };
        setPaidNotifs(prev => [newNotif, ...prev]);

        // 3. Auto-open the notification panel so user sees it
        setShowNotifPanel(true);
    };

    const handlePayNow = async (payment) => {
        if (!window.confirm(`Proceed to pay ₱${parseFloat(payment.amount).toFixed(2)} for ${payment.notes || 'Therapy Session'}?`)) return;

        try {
            // Update the payment status in Supabase
            const res = await fetch(`${SUPABASE_URL}/rest/v1/payments?id=eq.${payment.id}`, {
                method: 'PATCH',
                headers: {
                    apikey: SUPABASE_ANON_KEY,
                    Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
                    'Content-Type': 'application/json',
                    Prefer: 'return=representation'
                },
                body: JSON.stringify({ status: 'paid' })
            });

            if (res.ok) {
                // Instantly update the local UI state to reflect the payment
                setPayments(prev => prev.map(p => p.id === payment.id ? { ...p, status: 'paid' } : p));
                showPayToast(payment);
            } else {
                alert('Failed to process payment. Please try again.');
            }
        } catch (e) {
            console.error('[Payment Error]', e);
            alert('An unexpected error occurred.');
        }
    };

    // Note: Changed from buildTimeSlots() to buildTimeSlotsForDate(targetDate, ignoreApptId)
    const buildTimeSlotsForDate = (targetDate, ignoreApptId = null) => {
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
            if (targetDate === todayStr) {
                isPast = slotMin <= (now.getHours() * 60 + now.getMinutes());
            }

            const isBlockedByAdmin = blockedTimes.some(b => {
                if (b.is_full_day) return true;
                const [bsh, bsm] = (b.start_time || '00:00').split(':').map(Number);
                const [beh, bem] = (b.end_time || '23:59').split(':').map(Number);
                return Math.max(slotMin, bsh * 60 + bsm) < Math.min(slotEnd, beh * 60 + bem);
            });

            const isBooked = existingAppts.some(appt => {
                // If we are rescheduling, ignore the specific appointment's time block
                if (ignoreApptId && appt.id === ignoreApptId) return false;
                
                const [ah, am] = (appt.appointment_time || '00:00').split(':').map(Number);
                const apptMin = ah * 60 + am;
                const apptEnd = apptMin + 60;
                return Math.max(slotMin, apptMin) < Math.min(slotEnd, apptEnd);
            });

            const isBlocked = isBlockedByAdmin || isBooked;
            return { slot, isPast, isBlocked, isBooked, disabled: isPast || isBlocked };
        });
    };

    // ── Reschedule & Cancel Handlers ──────────────────────────────────────────

    const handleCancelAppt = async (appt) => {
        if (!window.confirm("Are you sure you want to cancel this appointment?")) return;
        try {
            const res = await fetch(`${SUPABASE_URL}/rest/v1/appointments?id=eq.${appt.id}`, {
                method: 'PATCH',
                headers: {
                    apikey: SUPABASE_ANON_KEY,
                    Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
                    'Content-Type': 'application/json',
                    Prefer: 'return=representation'
                },
                body: JSON.stringify({ status: 'cancelled' })
            });

            if (res.ok) {
                setAppointments(prev => prev.map(a => a.id === appt.id ? { ...a, status: 'cancelled' } : a));
                setViewAppt(null);

                // Cancel the linked payment if it hasn't been paid yet
                fetch(`${SUPABASE_URL}/rest/v1/payments?appointment_id=eq.${appt.id}&status=eq.unpaid`, {
                    method: 'PATCH',
                    headers: {
                        apikey: SUPABASE_ANON_KEY,
                        Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
                        'Content-Type': 'application/json'
                    },
                    body: JSON.stringify({ status: 'cancelled' })
                }).then(() => {
                    setPayments(prev => prev.map(p => p.appointment_id === appt.id && p.status === 'unpaid' ? { ...p, status: 'cancelled' } : p));
                });
            } else {
                alert('Failed to cancel appointment. Please try again.');
            }
        } catch (e) {
            console.error('[Cancel Error]', e);
            alert('An unexpected error occurred.');
        }
    };

    const handleOpenReschedule = async () => {
        const appt = viewAppt;
        setRescheduleAppt(appt);
        setReschDate(appt.appointment_date);
        setReschTime(appt.appointment_time?.slice(0,5) || '');
        setReschError('');
        setViewAppt(null); // Close the view modal
        await loadBlockedTimes(appt.therapist_id, appt.appointment_date);
    };

    const reschHandleDateChange = async (date) => {
        setReschDate(date);
        setReschTime('');
        if (date && rescheduleAppt) {
            await loadBlockedTimes(rescheduleAppt.therapist_id, date);
        }
    };

    const handleConfirmReschedule = async () => {
        if (!reschDate || !reschTime) {
            setReschError('Please select a valid date and time.');
            return;
        }
        setReschSaving(true);
        setReschError('');

        try {
            const res = await fetch(`${SUPABASE_URL}/rest/v1/appointments?id=eq.${rescheduleAppt.id}`, {
                method: 'PATCH',
                headers: {
                    apikey: SUPABASE_ANON_KEY,
                    Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
                    'Content-Type': 'application/json',
                    Prefer: 'return=representation'
                },
                body: JSON.stringify({
                    appointment_date: reschDate,
                    appointment_time: reschTime + ':00'
                })
            });

            if (res.ok) {
                const updatedData = await res.json();
                if (updatedData && updatedData.length > 0) {
                    setAppointments(prev => prev.map(a => a.id === rescheduleAppt.id ? updatedData[0] : a)
                        .sort((a,b) => b.appointment_date.localeCompare(a.appointment_date))
                    );
                }

                // Update the payment due date if it's still unpaid
                fetch(`${SUPABASE_URL}/rest/v1/payments?appointment_id=eq.${rescheduleAppt.id}&status=eq.unpaid`, {
                    method: 'PATCH',
                    headers: {
                        apikey: SUPABASE_ANON_KEY,
                        Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
                        'Content-Type': 'application/json',
                        Prefer: 'return=representation'
                    },
                    body: JSON.stringify({ due_date: reschDate })
                }).then(r => r.json()).then(pData => {
                    if (pData && pData.length > 0) {
                        setPayments(prev => prev.map(p => p.id === pData[0].id ? pData[0] : p));
                    }
                });

                setRescheduleAppt(null);
                alert("Appointment successfully rescheduled!");
            } else {
                setReschError('Failed to reschedule. Please try again.');
            }
        } catch (e) {
            console.error('[Reschedule Error]', e);
            setReschError('An unexpected error occurred.');
        } finally {
            setReschSaving(false);
        }
    };

    // ── nav ───────────────────────────────────────────────────────────────────
    const navItems = [
        { key: 'overview',     icon: 'fas fa-th-large',    label: 'Overview'     },
        { key: 'program',      icon: 'fas fa-running',      label: 'Program'      },
        { key: 'appointments', icon: 'far fa-calendar-alt', label: 'Appointments' },
        { key: 'progress',     icon: 'fas fa-chart-line',   label: 'Progress'     },
        { key: 'messages',     icon: 'far fa-comment-dots', label: 'Messages'     },
        { key: 'payments',     icon: 'fas fa-credit-card',  label: 'Payments'     },
    ];

    const tabTitle = {
        overview: `${getGreeting()}, ${firstName}`, program: 'Program',
        appointments: 'Appointments', progress: 'Progress',
        messages: 'Messages', payments: 'Payment History',
    };

    // ── Notification panel state ──────────────────────────────────────────────
    const [showNotifPanel, setShowNotifPanel] = React.useState(false);
    const notifRef = React.useRef(null);

    // Stores recently paid payment notifications (stay until dismissed)
    const [paidNotifs, setPaidNotifs] = React.useState([]);

    // Helper: format "2026-05-16" → "May 16, 2026"
    const fmtNotifDate = (dateStr) => {
        if (!dateStr) return '—';
        const [yr, mo, dy] = dateStr.split('-');
        const monthNames = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
        return `${monthNames[parseInt(mo,10)-1]} ${parseInt(dy,10)}, ${yr}`;
    };

    // Helper: format "09:30:00" → "9:30 AM"
    const fmtNotifTime = (timeStr) => {
        if (!timeStr) return '—';
        const [h, m] = timeStr.slice(0,5).split(':').map(Number);
        const period = h >= 12 ? 'PM' : 'AM';
        const h12 = h % 12 || 12;
        return `${h12}:${String(m).padStart(2,'0')} ${period}`;
    };

    // 1. Upcoming appointments (today + next 3 days, not cancelled/completed)
    const patNotifAppts = appointments
        .filter(a => {
            const diff = Math.ceil((new Date(a.appointment_date) - new Date(today)) / 86400000);
            return diff >= 0 && diff <= 3 && a.status !== 'cancelled' && a.status !== 'completed';
        })
        .slice(0, 5)
        .map(a => {
            const diff = Math.ceil((new Date(a.appointment_date) - new Date(today)) / 86400000);
            const when = diff === 0 ? 'Today' : diff === 1 ? 'Tomorrow' : `In ${diff} days`;
            return {
                id: `appt-${a.id}`,
                icon: 'fas fa-calendar-check',
                color: '#3b82f6',
                bg: '#dbeafe',
                title: `Appointment ${when}`,
                sub: `${fmtNotifDate(a.appointment_date)} at ${fmtNotifTime(a.appointment_time)}`,
                type: 'info',
                sortDate: new Date(`${a.appointment_date}T${a.appointment_time || '00:00:00'}`),
            };
        });

    // 2. Pending / overdue payments
    const patNotifPayments = payments
        .filter(p => p.status !== 'paid' && p.status !== 'partially_paid')
        .slice(0, 4)
        .map(p => {
            const isOverdue = p.due_date && p.due_date < today;
            const isDueToday = p.due_date && p.due_date === today;
            return {
                id: `pay-${p.id}`,
                icon: isOverdue ? 'fas fa-exclamation-circle' : 'fas fa-clock',
                color: isOverdue ? '#dc2626' : isDueToday ? '#d97706' : '#6366f1',
                bg:    isOverdue ? '#fee2e2' : isDueToday ? '#fef3c7' : '#ede9fe',
                title: isOverdue ? `Overdue: ₱${parseFloat(p.amount).toFixed(2)}`
                     : isDueToday ? `Due Today: ₱${parseFloat(p.amount).toFixed(2)}`
                     : `Pending: ₱${parseFloat(p.amount).toFixed(2)}`,
                sub: `Due ${fmtNotifDate(p.due_date)}`,
                type: 'warning',
                sortDate: new Date(p.due_date || p.created_at || today),
            };
        });

    // 3. Merge all + sort by date descending (newest first)
    // paidNotifs already have a sortDate set at creation time (Date.now())
    const patAllNotifs = [...paidNotifs, ...patNotifPayments, ...patNotifAppts]
        .sort((a, b) => (b.sortDate || 0) - (a.sortDate || 0));

    const patUnreadCount = patAllNotifs.length;

    const dismissPaidNotif = (id) => {
        setPaidNotifs(prev => prev.filter(n => n.id !== id));
    };

    // ── user dropdown ─────────────────────────────────────────────────────────
    const [showUserMenu, setShowUserMenu] = useState(false);
    const userMenuRef = useRef(null);

    // Close panel on outside click
    React.useEffect(() => {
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
        <div className={`pat-root${sidebarCollapsed ? ' pat-sidebar-collapsed' : ''}${darkMode ? ' pat-dark-mode' : ''}`}>

            {/* ══════════════════ SIDEBAR */}
            <nav className={`pat-sidebar${sidebarCollapsed ? ' collapsed' : ''}`}>
                <div className="pat-logo">
                    <div className="pat-logo-icon"><i className="fas fa-wave-square"></i></div>
                    {!sidebarCollapsed && <div><h2>ZYNTHERA</h2><span>Rehab Management</span></div>}
                </div>

                <button
                    className="pat-sidebar-toggle"
                    onClick={() => setSidebarCollapsed(v => !v)}
                    aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
                    title={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
                >
                    <i className={`fas fa-chevron-${sidebarCollapsed ? 'right' : 'left'}`}></i>
                </button>

                <ul className="pat-nav">
                    {navItems.map(({ key, icon, label }) => (
                        <li key={key}
                            className={activeTab === key ? 'active' : ''}
                            onClick={() => setActiveTab(key)}
                            title={sidebarCollapsed ? label : undefined}
                        >
                            <i className={icon}></i>
                            {!sidebarCollapsed && label}
                            {activeTab === key && <span className="pat-nav-dot" />}
                        </li>
                    ))}
                </ul>
                <div className="pat-sidebar-footer">
                    <button
                        className="pat-theme-btn"
                        onClick={() => setDarkMode(v => !v)}
                        title={darkMode ? 'Switch to light mode' : 'Switch to dark mode'}
                        aria-pressed={darkMode}
                    >
                        <i className={`fas fa-${darkMode ? 'sun' : 'moon'}`}></i>
                        {!sidebarCollapsed && <span>{darkMode ? 'Light Mode' : 'Dark Mode'}</span>}
                    </button>
                    <button className="pat-about-btn" title="About Us">
                        <i className="fas fa-info-circle"></i>
                        {!sidebarCollapsed && <span>About Us</span>}
                    </button>
                    <button className="pat-logout-btn" onClick={logout} title="Sign Out">
                        <i className="fas fa-sign-out-alt"></i>
                        {!sidebarCollapsed && <span>Sign Out</span>}
                    </button>
                </div>
            </nav>

            {/* ══════════════════ MAIN */}
            <main className="pat-main">

                {/* TOP BAR */}
                <header className="pat-topbar">
                    <h1 className="pat-topbar-title">{tabTitle[activeTab]}</h1>
                    <div className="pat-topbar-right">
                        {/* Search */}
                        <div className="pat-search">
                            <i className="fas fa-search pat-search-icon"></i>
                            <input type="text" placeholder="Search..." />
                        </div>

                        {/* ── NOTIFICATION BELL ── */}
                        <div className="pat-notif-wrap" ref={notifRef}>
                            <button
                                className="pat-notif-btn"
                                aria-label="Notifications"
                                onClick={() => setShowNotifPanel(v => !v)}
                            >
                                <i className="fas fa-bell"></i>
                                {patUnreadCount > 0 && (
                                    <span className="pat-notif-badge">{patUnreadCount > 9 ? '9+' : patUnreadCount}</span>
                                )}
                            </button>

                            {showNotifPanel && (
                                <div className="pat-notif-panel">
                                    <div className="pat-notif-panel-header">
                                        <span><i className="fas fa-bell"></i> Notifications</span>
                                        {patUnreadCount > 0 && (
                                            <span className="pat-notif-count-badge">{patUnreadCount} new</span>
                                        )}
                                    </div>

                                    {patAllNotifs.length === 0 ? (
                                        <div className="pat-notif-empty">
                                            <i className="fas fa-check-circle"></i>
                                            <p>All caught up!</p>
                                        </div>
                                    ) : (
                                        <ul className="pat-notif-list">
                                            {patAllNotifs.map(n => (
                                                <li key={n.id} className={`pat-notif-item${n.type === 'success' ? ' pat-notif-item-success' : ''}`}>
                                                    <div className="pat-notif-icon" style={{ background: n.bg, color: n.color }}>
                                                        <i className={n.icon}></i>
                                                    </div>
                                                    <div className="pat-notif-text">
                                                        <strong>{n.title}</strong>
                                                        <span>{n.sub}</span>
                                                    </div>
                                                    {n.dismissible && (
                                                        <button
                                                            className="pat-notif-dismiss"
                                                            onClick={() => dismissPaidNotif(n.id)}
                                                            aria-label="Dismiss"
                                                        >
                                                            <i className="fas fa-times"></i>
                                                        </button>
                                                    )}
                                                </li>
                                            ))}
                                        </ul>
                                    )}

                                    <div className="pat-notif-panel-footer">
                                        <button onClick={() => { setActiveTab('appointments'); setShowNotifPanel(false); }}>
                                            <i className="far fa-calendar-alt"></i> Appointments
                                        </button>
                                        <button onClick={() => { setActiveTab('payments'); setShowNotifPanel(false); }}>
                                            <i className="fas fa-credit-card"></i> Payments
                                        </button>
                                    </div>
                                </div>
                            )}
                        </div>

                        {/* Settings */}
                        <button className="pat-icon-btn" aria-label="Settings">
                            <i className="fas fa-cog"></i>
                        </button>

                        <div className="pat-topbar-user-wrap" ref={userMenuRef}>
                            <button
                                className="pat-topbar-user-btn"
                                onClick={() => setShowUserMenu(v => !v)}
                                aria-label="Account menu"
                            >
                                <div className="pat-topbar-user-info">
                                    <strong>{user?.userName || 'Patient'}</strong>
                                    <span>Patient</span>
                                </div>
                                <div className="pat-topbar-avatar">{fullInitials}</div>
                            </button>

                            {showUserMenu && (
                                <div className="pat-user-dropdown">
                                    <div className="pat-user-dropdown-header">
                                        <div className="pat-user-dropdown-avatar">{fullInitials}</div>
                                        <div>
                                            <strong>{user?.userName || 'Patient'}</strong>
                                            <span>Patient</span>
                                        </div>
                                    </div>
                                    <div className="pat-user-dropdown-body">
                                        <div className="pat-user-dropdown-row">
                                            <i className="fas fa-envelope"></i>
                                            <span>{user?.email || '—'}</span>
                                        </div>
                                        <div className="pat-user-dropdown-row">
                                            <i className="fas fa-id-badge"></i>
                                            <span>Patient ID: {shortId(user?.id)}</span>
                                        </div>
                                        <div className="pat-user-dropdown-row">
                                            <i className="fas fa-user"></i>
                                            <span>Role: Patient</span>
                                        </div>
                                    </div>
                                    <div className="pat-user-dropdown-footer">
                                        <button className="pat-user-dropdown-logout" onClick={logout}>
                                            <i className="fas fa-sign-out-alt"></i> Sign Out
                                        </button>
                                    </div>
                                </div>
                            )}
                        </div>
                    </div>
                </header>

                {/* ════════════ OVERVIEW */}
                {activeTab === 'overview' && (
                    <section className="pat-content">
                        <div className="pat-overview-grid">
                            <div className="pat-overview-left">
                                {programs.length > 0 && (
                                    <p className="pat-active-program-label">Your Active Programs ({programs.length})</p>
                                )}
                                <div className="pat-card">
                                    <div className="pat-card-header">
                                        <h3><i className="far fa-calendar-alt"></i> Upcoming Appointments</h3>
                                        <button className="pat-link-btn" onClick={() => setActiveTab('appointments')}>VIEW ALL</button>
                                    </div>
                                    {upcomingAppts.length === 0 ? (
                                        <p className="pat-empty-msg">No upcoming appointments.</p>
                                    ) : upcomingAppts.slice(0, 3).map(a => (
                                        <div key={a.id} className="pat-appt-row">
                                            <span className="pat-appt-date">{a.appointment_date}</span>
                                            <span className="pat-appt-time">{a.appointment_time?.slice(0,5) || '—'}</span>
                                            <span className="pat-appt-type">{a.type || 'Session'}</span>
                                        </div>
                                    ))}
                                    <button className="pat-dark-btn" onClick={() => setActiveTab('appointments')}>View All Appointments</button>
                                </div>
                                <div className="pat-card pat-prog-progress-card">
                                    <h3 className="pat-prog-title"><span className="pat-green-dot"></span> Program Progress</h3>
                                    <div className="pat-progress-row">
                                        <span>Exercise Completion</span>
                                        <span className="pat-progress-pct">{goalProgress}%</span>
                                    </div>
                                    <div className="pat-progress-bar-wrap pat-progress-bar-lg">
                                        <div className="pat-progress-bar-fill" style={{ width: `${goalProgress}%` }}></div>
                                    </div>
                                    <div className="pat-progress-row pat-sessions-row">
                                        <span>Sessions Completed</span>
                                        <span className="pat-sessions-val">{allCompletedEx}</span>
                                    </div>
                                </div>
                            </div>
                            <div className="pat-overview-right">
                                <p className="pat-section-label">QUICK STATS</p>
                                <div className="pat-quick-stats">
                                    <div className="pat-qs-card">
                                        <div className="pat-qs-icon pat-qs-green"><i className="fas fa-check"></i></div>
                                        <h2>{allCompletedEx}</h2><p>Completed</p>
                                    </div>
                                    <div className="pat-qs-card">
                                        <div className="pat-qs-icon pat-qs-red"><i className="fas fa-chart-line"></i></div>
                                        <h2>{avgPain}/10</h2><p>Avg Pain</p>
                                    </div>
                                    <div className="pat-qs-card">
                                        <div className="pat-qs-icon pat-qs-orange"><i className="far fa-calendar"></i></div>
                                        <h2>{appointments.length}</h2><p>Appointments</p>
                                    </div>
                                    <div className="pat-qs-card">
                                        <div className="pat-qs-icon pat-qs-teal"><span style={{ fontSize:'0.6rem', fontWeight:700, color:'#14b8a6' }}>●</span></div>
                                        <h2>{goalProgress}%</h2><p>Goal Progress</p>
                                    </div>
                                </div>
                                <div className="pat-card" style={{ marginTop: '1rem' }}>
                                    <h3 className="pat-card-section-title"><i className="fas fa-chart-line"></i> Recent Activity</h3>
                                    {progressRecords.length === 0 ? <p className="pat-empty-msg">No recent activity.</p> :
                                        [...progressRecords]
                                            .sort((a, b) => new Date(b.date_submitted) - new Date(a.date_submitted))
                                            .slice(0, 3)
                                            .map(r => {
                                                const exName = allExercises.find(e => String(e.id) === String(r.exercise_id))?.name || `Exercise #${r.exercise_id}`;
                                                return (
                                                    <div key={r.id} className="pat-activity-row">
                                                        <div className="pat-activity-icon"><i className="fas fa-check"></i></div>
                                                        <div>
                                                            <strong>{exName}</strong>
                                                            <p>{r.completed_sets} sets × {r.completed_reps} reps</p>
                                                            <span>{timeAgo(r.date_submitted)}</span>
                                                        </div>
                                                    </div>
                                                );
                                            })
                                    }
                                </div>
                                <div className="pat-card" style={{ marginTop: '1rem' }}>
                                    <h3 className="pat-card-section-title"><i className="fas fa-medal"></i> Achievements</h3>
                                    <div className="pat-achievements">
                                        <div className="pat-achieve-item"><div className="pat-achieve-icon">🏆</div><span>0</span><p>Day Streak</p></div>
                                        <div className="pat-achieve-item"><div className="pat-achieve-icon">🎯</div><span>{allCompletedEx}</span><p>Sessions</p></div>
                                        <div className="pat-achieve-item"><div className="pat-achieve-icon">⚡</div><span>{goalProgress}%</span><p>Goal</p></div>
                                    </div>
                                </div>
                            </div>
                        </div>
                    </section>
                )}

                {/* ════════════ PROGRAM TAB */}
                {activeTab === 'program' && (
                    <section className="pat-content">
                        {programs.length === 0 ? (
                            <div className="pat-empty-full">
                                <i className="fas fa-running"></i>
                                <p>No active program assigned yet.</p>
                            </div>
                        ) : (
                            <>
                                {programs.length > 1 && (
                                    <div style={{ display:'flex', gap:'0.6rem', marginBottom:'1.25rem', flexWrap:'wrap' }}>
                                        {programs.map((p, i) => (
                                            <button key={p.program.id} onClick={() => setSelectedProgIdx(i)}
                                                style={{
                                                    padding:'0.5rem 1.2rem', borderRadius:'20px', border:'1.5px solid',
                                                    borderColor: selectedProgIdx === i ? '#3b82f6' : '#e2e8f0',
                                                    background:  selectedProgIdx === i ? '#3b82f6' : '#fff',
                                                    color:       selectedProgIdx === i ? '#fff'    : '#334155',
                                                    fontWeight:600, fontSize:'0.84rem', cursor:'pointer',
                                                    fontFamily:'inherit', transition:'all 0.15s',
                                                }}>
                                                {p.program.title}
                                            </button>
                                        ))}
                                    </div>
                                )}

                                {currentProg && (
                                    <div className="pat-card" style={{ padding:'2rem' }}>
                                        <div className="pat-prog-grid">
                                            <div className="pat-prog-left">
                                                <div className="pat-prog-header-row">
                                                    <div>
                                                        <h2 className="pat-prog-name">{currentProg.program.title}</h2>
                                                        <p className="pat-prog-meta">
                                                            <i className="far fa-clock"></i> {currentProg.program.duration ? `${currentProg.program.duration} weeks` : '—'} &nbsp;
                                                            <span className="pat-completed-label">{completedEx}/{totalEx} Completed</span>
                                                        </p>
                                                    </div>
                                                </div>

                                                <p className="pat-section-label" style={{ marginBottom:'0.75rem' }}>EXERCISE PLAYLIST</p>

                                                <div className="pat-exercise-grid">
                                                    {currentExs.length === 0 ? (
                                                        <p className="pat-empty-msg">No exercises assigned.</p>
                                                    ) : currentExs.map((ex, i) => {
                                                        const done = isExDone(ex);
                                                        // Check if the exercise has any saved progress but is not yet fully done
                                                        const inProgress = !done && progressRecords.some(
                                                            p => String(p.exercise_id) === String(ex.id) && (p.completed_sets || 0) > 0
                                                        );

                                                        return (
                                                            <div key={ex.id} className={`pat-ex-card ${done ? 'done' : ''}`}>
                                                                <div className="pat-ex-top">
                                                                    {done
                                                                        ? <div className="pat-ex-check"><i className="fas fa-check"></i></div>
                                                                        : <div className="pat-ex-play"><i className="fas fa-play"></i></div>
                                                                    }
                                                                    <div>
                                                                        <strong>{ex.name || `Exercise ${i + 1}`}</strong>
                                                                        <p>{ex.sets} sets × {ex.reps} reps</p>
                                                                    </div>
                                                                </div>
                                                                <button className="pat-ex-btn" onClick={() => openExercise(ex)}>
                                                                    {/* Dynamically display Review, Continue, or Start Exercise */}
                                                                    {done ? 'Review' : inProgress ? 'Continue' : 'Start Exercise'}
                                                                </button>
                                                            </div>
                                                        );
                                                    })}
                                                </div>
                                            </div>

                                            <div className="pat-prog-right">
                                                {currentProg.program.therapist_note && (
                                                    <div className="pat-note-card">
                                                        <p className="pat-note-label">📌 THERAPIST NOTE</p>
                                                        <p className="pat-note-text">"{currentProg.program.therapist_note}"</p>
                                                    </div>
                                                )}
                                                <div className="pat-card" style={{ padding:'1.25rem' }}>
                                                    <h3 style={{ fontWeight:700, marginBottom:'1rem', fontSize:'0.95rem' }}>Program Progress</h3>
                                                    <div className="pat-progress-row">
                                                        <span>Completion Rate</span><span>{goalProgress}%</span>
                                                    </div>
                                                    <div className="pat-progress-bar-wrap">
                                                        <div className="pat-progress-bar-fill" style={{ width:`${goalProgress}%` }}></div>
                                                    </div>
                                                    <div className="pat-status-row">
                                                        <span>Status</span>
                                                        <span className="pat-status-badge">Active</span>
                                                    </div>
                                                </div>

                                                {programs.length > 1 && (
                                                    <div className="pat-card" style={{ padding:'1.25rem', marginTop:'1rem' }}>
                                                        <h3 style={{ fontWeight:700, fontSize:'0.9rem', marginBottom:'0.75rem' }}>All Programs</h3>
                                                        {programs.map((p, i) => (
                                                            <div key={p.program.id} onClick={() => setSelectedProgIdx(i)}
                                                                style={{
                                                                    display:'flex', alignItems:'center', gap:'0.6rem',
                                                                    padding:'0.6rem 0.75rem', borderRadius:'8px', marginBottom:'0.4rem',
                                                                    cursor:'pointer',
                                                                    background: selectedProgIdx === i ? '#eff6ff' : '#f8fafc',
                                                                    border:`1.5px solid ${selectedProgIdx === i ? '#3b82f6' : '#e2e8f0'}`,
                                                                }}>
                                                                <i className="fas fa-running" style={{ color: selectedProgIdx === i ? '#3b82f6' : '#94a3b8', fontSize:'0.85rem' }}></i>
                                                                <span style={{ fontSize:'0.84rem', fontWeight:600, color: selectedProgIdx === i ? '#1d4ed8' : '#334155', flex:1 }}>
                                                                    {p.program.title}
                                                                </span>
                                                                <span style={{ fontSize:'0.72rem', color:'#94a3b8' }}>{p.exercises.length} ex</span>
                                                            </div>
                                                        ))}
                                                    </div>
                                                )}
                                            </div>
                                        </div>
                                    </div>
                                )}
                            </>
                        )}
                    </section>
                )}

                {/* ════════════ PROGRESS TAB */}
                {activeTab === 'progress' && (
                    <section className="pat-content">
                        <div className="pat-card" style={{ marginBottom:'1.25rem', padding:'1.5rem' }}>
                            <h3 style={{ fontWeight:700, fontSize:'1rem' }}>Program Overview</h3>
                            <p style={{ fontSize:'0.78rem', color:'#94a3b8', marginBottom:'1.25rem' }}>Your current rehabilitation program status</p>
                            {programs.length > 0 ? (
                                <>
                                    {programs.map(p => {
                                        const pp = progProgress(p);
                                        const doneCount = p.exercises.filter(ex =>
                                            progressRecords.some(r => String(r.exercise_id) === String(ex.id) && r.status === true)
                                        ).length;
                                        return (
                                            <div key={p.program.id} style={{ marginBottom:'1.25rem' }}>
                                                <div className="pat-progress-row" style={{ marginBottom:'0.35rem' }}>
                                                    <strong>{p.program.title}</strong>
                                                    <span style={{ color: pp === 100 ? '#22c55e' : '#94a3b8', fontWeight:600 }}>
                                                        {doneCount}/{p.exercises.length} · {pp}%
                                                    </span>
                                                </div>
                                                <div className="pat-progress-bar-wrap" style={{ marginBottom:'0.25rem' }}>
                                                    <div className="pat-progress-bar-fill" style={{ width:`${pp}%` }}></div>
                                                </div>
                                            </div>
                                        );
                                    })}
                                    <div className="pat-prog-stats-row">
                                        <div className="pat-prog-stat">
                                            <i className="fas fa-wave-square" style={{ color:'#3b82f6' }}></i>
                                            <div><span className="pat-prog-stat-label">TOTAL EXERCISES</span><strong>{totalAllEx}</strong></div>
                                        </div>
                                        <div className="pat-prog-stat">
                                            <i className="fas fa-check" style={{ color:'#3b82f6' }}></i>
                                            <div><span className="pat-prog-stat-label">COMPLETED</span><strong>{allCompletedEx}</strong></div>
                                        </div>
                                        <div className="pat-prog-stat">
                                            <i className="fas fa-heart" style={{ color:'#3b82f6' }}></i>
                                            <div><span className="pat-prog-stat-label">AVG PAIN</span><strong>{avgPain}/10</strong></div>
                                        </div>
                                        <div className="pat-prog-stat">
                                            <i className="fas fa-fire" style={{ color:'#3b82f6' }}></i>
                                            <div><span className="pat-prog-stat-label">STREAK</span><strong>0 days</strong></div>
                                        </div>
                                    </div>
                                </>
                            ) : <p className="pat-empty-msg">No active program.</p>}
                        </div>

                        <div className="pat-card" style={{ padding:'1.5rem' }}>
                            <h3 style={{ fontWeight:700, fontSize:'1rem' }}>Activity Log</h3>
                            <p style={{ fontSize:'0.78rem', color:'#94a3b8', marginBottom:'1.25rem' }}>Your latest exercise sessions</p>
                            {progressRecords.length === 0 ? <p className="pat-empty-msg">No sessions recorded yet.</p> : [...progressRecords]
                                .sort((a, b) => new Date(b.date_submitted) - new Date(a.date_submitted))
                                .map(r => {
                                    const exName = allExercises.find(e => String(e.id) === String(r.exercise_id))?.name || `Exercise #${r.exercise_id}`;
                                    const progName = programs.find(p => String(p.program.id) === String(r.program_id))?.program?.title || '—';
                                    return (
                                        <div key={r.id} className="pat-log-row">
                                            <div>
                                                <strong>{exName}</strong>
                                                <p style={{ fontSize:'0.78rem', color:'#94a3b8', marginTop:'0.15rem' }}>{progName}</p>
                                                <p>{fmtDate(r.date_submitted)} at {r.date_submitted?.slice(11,16) || '—'}</p>
                                            </div>
                                            <div className="pat-log-meta">
                                                <div>
                                                    <span className="pat-log-label">PAIN LEVEL</span>
                                                    <span style={{
                                                        fontWeight: 700, fontSize: '0.9rem',
                                                        color: (r.pain_level || 0) <= 3 ? '#22c55e' : (r.pain_level || 0) <= 6 ? '#f59e0b' : '#ef4444',
                                                    }}>
                                                        {r.pain_level || 0}/10
                                                    </span>
                                                </div>
                                                <div><span className="pat-log-label">SETS × REPS</span><strong>{r.completed_sets} × {r.completed_reps}</strong></div>
                                            </div>
                                        </div>
                                    );
                                })
                            }
                        </div>
                    </section>
                )}

                {/* ════════════ APPOINTMENTS TAB */}
                {activeTab === 'appointments' && (
                    <section className="pat-content">
                        <div className="pat-appt-toolbar">
                            <div>
                                <h2 className="pat-appt-page-title">My Appointments</h2>
                                <p className="pat-appt-page-sub">View and manage your scheduled sessions</p>
                            </div>
                            <button className="pat-book-wizard-btn" onClick={openWizard}>
                                <i className="fas fa-plus"></i> Book Appointment
                            </button>
                        </div>

                        <div className="pat-appt-stats">
                            {[
                                { label: 'Total',     val: appointments.length,                                                                        icon: 'far fa-calendar-alt', color: '#3b82f6', bg: '#dbeafe' },
                                { label: 'Upcoming',  val: appointments.filter(a => a.appointment_date >= today && a.status !== 'cancelled').length,   icon: 'fas fa-clock',        color: '#8b5cf6', bg: '#ede9fe' },
                                { label: 'Completed', val: appointments.filter(a => a.status === 'completed').length,                                  icon: 'fas fa-check-circle', color: '#22c55e', bg: '#dcfce7' },
                                { label: 'Cancelled', val: appointments.filter(a => a.status === 'cancelled').length,                                  icon: 'fas fa-times-circle', color: '#ef4444', bg: '#fee2e2' },
                            ].map(s => (
                                <div key={s.label} className="pat-appt-stat-card">
                                    <div className="pat-appt-stat-icon" style={{ background: s.bg, color: s.color }}>
                                        <i className={s.icon}></i>
                                    </div>
                                    <div>
                                        <h3>{s.val}</h3>
                                        <p>{s.label}</p>
                                    </div>
                                </div>
                            ))}
                        </div>

                        {appointments.length === 0 ? (
                            <div className="pat-appt-empty-state">
                                <div className="pat-appt-empty-icon"><i className="far fa-calendar-alt"></i></div>
                                <h3>No appointments yet</h3>
                                <p>Click "+ Book Appointment" to schedule your first session</p>
                                <button className="pat-book-wizard-btn" style={{ marginTop: '1rem' }} onClick={openWizard}>
                                    <i className="fas fa-plus"></i> Book Appointment
                                </button>
                            </div>
                        ) : (
                            <div className="pat-appt-log">
                                {[...appointments]
                                    .sort((a,b) => b.appointment_date.localeCompare(a.appointment_date))
                                    .map(a => {
                                        const isPast = a.appointment_date < today;
                                        const statusCls   = a.status === 'completed' ? 'pat-appt-badge-green'
                                                          : a.status === 'cancelled'  ? 'pat-appt-badge-red'
                                                          : isPast                    ? 'pat-appt-badge-gray'
                                                          :                             'pat-appt-badge-blue';
                                        const statusLabel = a.status === 'completed' ? '✓ Completed'
                                                          : a.status === 'cancelled'  ? '✕ Cancelled'
                                                          : isPast                    ? 'Missed'
                                                          :                             'Scheduled';
                                        return (
                                            <div key={a.id} className="pat-appt-card" onClick={() => handleViewAppt(a)}>
                                                <div className="pat-appt-card-left">
                                                    <div className="pat-appt-date-block">
                                                        <span className="pat-appt-day">
                                                            {new Date(a.appointment_date + 'T00:00').toLocaleDateString('en-PH', { day: '2-digit' })}
                                                        </span>
                                                        <span className="pat-appt-month">
                                                            {new Date(a.appointment_date + 'T00:00').toLocaleDateString('en-PH', { month: 'short', year: 'numeric' })}
                                                        </span>
                                                    </div>
                                                </div>
                                                <div className="pat-appt-card-body">
                                                    <div className="pat-appt-card-row1">
                                                        <strong>{a.appointment_type || a.type || 'Therapy Session'}</strong>
                                                        <span className={`pat-appt-badge ${statusCls}`}>{statusLabel}</span>
                                                    </div>
                                                    <div className="pat-appt-card-row2">
                                                        <span><i className="fas fa-clock"></i> {fmtTime12(a.appointment_time?.slice(0,5))}</span>
                                                        {a.notes && <span className="pat-appt-note"><i className="far fa-sticky-note"></i> {a.notes}</span>}
                                                    </div>
                                                </div>
                                            </div>
                                        );
                                    })
                                }
                            </div>
                        )}
                    </section>
                )}

                {/* ════════════ MESSAGES TAB */}
                {activeTab === 'messages' && (
                    <section className="pat-content pat-messages-section">
                        <div className="pat-chat-wrap pat-chat-center">
                            <div className="pat-chat-header">
                                <div className="pat-chat-bot-avatar"><i className="fas fa-robot"></i></div>
                                <div>
                                    <strong>Zyn AI Assistant</strong>
                                    <p><span className="pat-online-dot"></span> Online · Zynthera Rehabilitation AI</p>
                                </div>
                            </div>
                            <div className="pat-chat-messages">
                                {messages.map((msg, i) => (
                                    <div key={i} className={`pat-msg-row ${msg.sender === 'user' ? 'user' : 'bot'}`}>
                                        {msg.sender === 'bot' && <div className="pat-bot-avatar"><i className="fas fa-robot"></i></div>}
                                        <div className={`pat-bubble ${msg.sender === 'user' ? 'pat-bubble-user' : 'pat-bubble-bot'}`}>{msg.text}</div>
                                    </div>
                                ))}
                                {isTyping && <div className="pat-typing">Zyn is typing...</div>}
                                <div ref={chatEndRef} />
                            </div>
                            <div className="pat-chips">
                                {quickChips.map(chip => (
                                    <button key={chip} className="pat-chip" onClick={() => handleSendMessage(chip.replace(' →',''))}>{chip}</button>
                                ))}
                            </div>
                            <div className="pat-chat-input-row">
                                <input type="text" className="pat-chat-input" placeholder="Ask Zyn anything about your rehab..."
                                    value={chatInput} onChange={e => setChatInput(e.target.value)}
                                    onKeyDown={e => e.key === 'Enter' && handleSendMessage()} />
                                <button className="pat-chat-send" onClick={() => handleSendMessage()} disabled={isTyping}>Send</button>
                            </div>
                        </div>
                    </section>
                )}

                {/* ════════════ PAYMENTS TAB */}
                {activeTab === 'payments' && (
                    <section className="pat-content">
                        <div className="pat-pay-stats" style={{ marginTop:'1.25rem' }}>
                            <div className="pat-card pat-pay-card">
                                <div className="pat-pay-card-top"><span>Total Paid</span><div className="pat-pay-icon pat-pay-icon-green"><i className="fas fa-check-circle"></i></div></div>
                                <h2>₱{totalPaid.toFixed(2)}</h2>
                                <p>{payments.filter(p => p.status === 'paid' || p.status === 'partially_paid').length} completed</p>
                            </div>
                            <div className="pat-card pat-pay-card">
                                <div className="pat-pay-card-top"><span>Unpaid</span><div className="pat-pay-icon pat-pay-icon-orange"><i className="far fa-clock"></i></div></div>
                                <h2>₱{totalPending.toFixed(2)}</h2>
                                <p>{payments.filter(p => p.status === 'unpaid').length} unpaid</p>
                            </div>
                            <div className="pat-card pat-pay-card">
                                <div className="pat-pay-card-top"><span>Total Transactions</span><div className="pat-pay-icon pat-pay-icon-blue"><i className="fas fa-receipt"></i></div></div>
                                <h2>{payments.length}</h2><p>all time</p>
                            </div>
                        </div>

                        {/* NEW PENDING PAYMENTS SECTION */}
                        {payments.filter(p => p.status === 'unpaid').length > 0 && (
                            <div className="pat-pending-pay-container">
                                <div className="pat-pending-pay-header">
                                    <i className="far fa-clock"></i>
                                    <h4>Pending Payments</h4>
                                </div>
                                <p className="pat-pending-pay-sub">Please complete these payments</p>
                                
                                <div className="pat-pending-pay-list">
                                    {payments.filter(p => p.status === 'unpaid').map(p => (
                                        <div key={p.id} className="pat-pending-pay-item">
                                            <div className="pat-pending-pay-info">
                                                <strong>{p.notes || 'Therapy Session'}</strong>
                                                <span>Invoice: {p.invoice_id || `INV-${shortId(p.id)}`} • {p.due_date || p.created_at?.slice(0,10)}</span>
                                            </div>
                                            <div className="pat-pending-pay-action">
                                                <strong>₱{parseFloat(p.amount || 0).toFixed(2)}</strong>
                                                <button className="pat-pay-now-btn" onClick={() => handlePayNow(p)}>
                                                    <i className="far fa-credit-card"></i> Pay Now
                                                </button>
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        )}
                        {/* END NEW PENDING PAYMENTS SECTION */}

                        <div className="pat-card" style={{ marginTop:'1.5rem' }}>
                            <div style={{ padding:'1.5rem 1.5rem 1rem' }}>
                                <h3 style={{ fontWeight:700 }}>Transaction History</h3>
                                <p style={{ fontSize:'0.78rem', color:'#94a3b8' }}>All your payment records</p>
                            </div>
                            <table className="pat-table">
                                {/* 1. Optional: Change the header from DATE to DUE DATE for clarity */}
                                <thead><tr><th>DUE DATE</th><th>INVOICE</th><th>DESCRIPTION</th><th>AMOUNT</th><th>STATUS</th></tr></thead>
                                <tbody>
                                    {payments.length === 0 ? (
                                        <tr><td colSpan={5} className="pat-table-empty">No transactions yet.</td></tr>
                                    ) : payments.map(p => (
                                        <tr key={p.id}>
                                            {/* 2. Change this cell to display due_date instead of created_at */}
                                            <td>{p.due_date || '—'}</td>
                                            
                                            <td>{p.invoice_id || `INV-${shortId(p.id)}`}</td>
                                            <td>{p.notes || 'Therapy Session'}</td>
                                            <td><strong>₱{parseFloat(p.amount || 0).toFixed(2)}</strong></td>
                                            <td><span className={`pat-badge pat-badge-${
                                                p.status === 'paid'            ? 'green'  :
                                                p.status === 'partially_paid'  ? 'blue'   :
                                                p.status === 'unpaid'          ? 'orange' :
                                                p.status === 'cancelled'       ? 'red'    :
                                                p.status === 'refunded'        ? 'red'    : 'orange'
                                            }`}>{p.status}</span></td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    </section>
                )}

            </main>

            {/* ════════════════════════ EXERCISE MODAL */}
            {showExModal && activeEx && (
                <div className="pat-modal-overlay" onClick={() => setShowExModal(false)}>
                    <div className="pat-modal" style={{ maxWidth:580 }} onClick={e => e.stopPropagation()}>
                        <div className="pat-modal-header">
                            <h3>{activeEx.name || 'Exercise'}</h3>
                            <button className="pat-modal-close" onClick={() => setShowExModal(false)}>&times;</button>
                        </div>
                        <div style={{ padding:0 }}>
                            <div style={{ background:'#0f172a', overflow:'hidden' }}>
                                {activeEx.video_url ? (
                                    <video key={activeEx.video_url} controls autoPlay
                                        style={{ width:'100%', maxHeight:300, display:'block', objectFit:'contain' }}>
                                        <source src={activeEx.video_url} />
                                        Your browser does not support video playback.
                                    </video>
                                ) : (
                                    <div style={{ height:180, display:'flex', flexDirection:'column', alignItems:'center', justifyContent:'center', color:'#64748b', gap:'0.5rem' }}>
                                        <i className="fas fa-video-slash" style={{ fontSize:'2rem' }}></i>
                                        <span style={{ fontSize:'0.85rem' }}>No video available</span>
                                    </div>
                                )}
                            </div>
                            <div style={{ padding:'1.5rem' }}>
                                <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:'1.25rem' }}>
                                    <div>
                                        <p style={{ fontSize:'0.72rem', color:'#94a3b8', fontWeight:700, textTransform:'uppercase', letterSpacing:'0.05em' }}>Exercise Details</p>
                                        <p style={{ fontSize:'0.9rem', fontWeight:600, color:'#0f172a', marginTop:'0.25rem' }}>
                                            {activeEx.sets} sets × {activeEx.reps} reps
                                        </p>
                                    </div>
                                    {exDone ? (
                                        <span style={{ background:'#dcfce7', color:'#166534', padding:'0.35rem 1rem', borderRadius:'20px', fontWeight:700, fontSize:'0.82rem' }}>✓ Completed!</span>
                                    ) : (
                                        <span style={{ background:'#dbeafe', color:'#1d4ed8', padding:'0.35rem 1rem', borderRadius:'20px', fontWeight:700, fontSize:'0.82rem' }}>
                                            Set {currentSet} of {activeEx.sets}
                                        </span>
                                    )}
                                </div>
                                <div style={{ display:'flex', gap:'0.5rem', marginBottom:'1.5rem', flexWrap:'wrap' }}>
                                    {Array.from({ length: activeEx.sets }, (_, i) => (
                                        <div key={i} style={{
                                            width:38, height:38, borderRadius:'50%',
                                            display:'flex', alignItems:'center', justifyContent:'center',
                                            fontWeight:700, fontSize:'0.82rem', transition:'all 0.2s',
                                            background: i < setsCompleted ? '#22c55e' : (i === setsCompleted && !exDone) ? '#3b82f6' : '#f1f5f9',
                                            color:      i < setsCompleted ? '#fff'    : (i === setsCompleted && !exDone) ? '#fff'    : '#94a3b8',
                                            border:`2px solid ${i < setsCompleted ? '#22c55e' : (i === setsCompleted && !exDone) ? '#3b82f6' : '#e2e8f0'}`,
                                        }}>
                                            {i < setsCompleted ? <i className="fas fa-check" style={{ fontSize:'0.75rem' }}></i> : i + 1}
                                        </div>
                                    ))}
                                </div>
                                {!exDone && (
                                    <div style={{ background:'#f8fafc', border:'1px solid #e2e8f0', borderRadius:'10px', padding:'0.85rem 1rem', marginBottom:'1.25rem', display:'flex', alignItems:'center', gap:'0.75rem' }}>
                                        <i className="fas fa-redo" style={{ color:'#3b82f6' }}></i>
                                        <span style={{ fontSize:'0.88rem', color:'#334155' }}>
                                            Complete <strong>{activeEx.reps} reps</strong> then tap the button below
                                        </span>
                                    </div>
                                )}
                                {exDone ? (
                                    <div style={{ textAlign:'center' }}>
                                        <div style={{ width:60, height:60, borderRadius:'50%', background:'#dcfce7', display:'flex', alignItems:'center', justifyContent:'center', margin:'0 auto 0.75rem' }}>
                                            <i className="fas fa-check" style={{ color:'#22c55e', fontSize:'1.4rem' }}></i>
                                        </div>
                                        <p style={{ fontWeight:700, fontSize:'1rem', color:'#0f172a', marginBottom:'0.25rem' }}>Exercise Complete!</p>
                                        <p style={{ fontSize:'0.82rem', color:'#64748b', marginBottom:'1.25rem' }}>Great job! All {activeEx.sets} sets finished.</p>
                                        <button onClick={() => setShowExModal(false)}
                                            style={{ width:'100%', padding:'0.85rem', background:'#0f172a', color:'#fff', border:'none', borderRadius:'10px', fontFamily:'inherit', fontSize:'0.95rem', fontWeight:700, cursor:'pointer' }}>
                                            Done
                                        </button>
                                    </div>
                                ) : (
                                    <button onClick={requestCompleteSet}
                                        style={{ width:'100%', padding:'0.9rem', background:'#3b82f6', color:'#fff', border:'none', borderRadius:'10px', fontFamily:'inherit', fontSize:'0.95rem', fontWeight:700, cursor:'pointer' }}>
                                        ✓ Complete Set {currentSet}
                                    </button>
                                )}
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {/* ════════════════════════ CONFIRM SET DIALOG */}
            {showConfirm && activeEx && (
                <div className="pat-modal-overlay" style={{ zIndex: 300 }} onClick={() => setShowConfirm(false)}>
                    <div className="pat-modal" style={{ maxWidth: 380 }} onClick={e => e.stopPropagation()}>
                        <div className="pat-modal-header">
                            <h3>Confirm Set {currentSet}</h3>
                            <button className="pat-modal-close" onClick={() => setShowConfirm(false)}>&times;</button>
                        </div>
                        <div style={{ padding: '1.5rem', textAlign: 'center' }}>
                            <div style={{ width:56, height:56, borderRadius:'50%', background:'#dbeafe', display:'flex', alignItems:'center', justifyContent:'center', margin:'0 auto 1rem' }}>
                                <i className="fas fa-check" style={{ color:'#3b82f6', fontSize:'1.3rem' }}></i>
                            </div>
                            <p style={{ fontWeight:700, fontSize:'1rem', color:'#0f172a', marginBottom:'0.4rem' }}>
                                Complete Set {currentSet} of {activeEx.sets}?
                            </p>
                            <p style={{ fontSize:'0.85rem', color:'#64748b', marginBottom:'1.5rem' }}>
                                Make sure you've finished all <strong>{activeEx.reps} reps</strong> before confirming.
                            </p>
                            <div style={{ display:'flex', gap:'0.75rem' }}>
                                <button onClick={() => setShowConfirm(false)}
                                    style={{ flex:1, padding:'0.75rem', background:'#f1f5f9', color:'#475569', border:'none', borderRadius:'10px', fontFamily:'inherit', fontSize:'0.9rem', fontWeight:600, cursor:'pointer' }}>
                                    Not yet
                                </button>
                                <button onClick={handleConfirmSet}
                                    style={{ flex:1, padding:'0.75rem', background:'#3b82f6', color:'#fff', border:'none', borderRadius:'10px', fontFamily:'inherit', fontSize:'0.9rem', fontWeight:700, cursor:'pointer' }}>
                                    ✓ Yes, done!
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {/* ════════════════════════ PAIN LEVEL MODAL */}
            {showPainModal && activeEx && (
                <div className="pat-modal-overlay" style={{ zIndex: 300 }} onClick={() => {}}>
                    <div className="pat-modal" style={{ maxWidth: 420 }} onClick={e => e.stopPropagation()}>
                        <div className="pat-modal-header">
                            <h3>How are you feeling?</h3>
                        </div>
                        <div style={{ padding: '1.5rem' }}>
                            <p style={{ fontSize:'0.88rem', color:'#64748b', marginBottom:'1.5rem', textAlign:'center' }}>
                                Rate your pain level after completing <strong>{activeEx.name}</strong>
                            </p>
                            <div style={{ textAlign:'center', marginBottom:'1rem' }}>
                                <div style={{
                                    width:72, height:72, borderRadius:'50%',
                                    background: painLevel <= 3 ? '#dcfce7' : painLevel <= 6 ? '#fef3c7' : '#fee2e2',
                                    display:'flex', alignItems:'center', justifyContent:'center',
                                    margin:'0 auto 0.5rem',
                                    border: `3px solid ${painLevel <= 3 ? '#22c55e' : painLevel <= 6 ? '#f59e0b' : '#ef4444'}`,
                                    transition:'all 0.2s',
                                }}>
                                    <span style={{ fontSize:'1.6rem', fontWeight:800, color: painLevel <= 3 ? '#166534' : painLevel <= 6 ? '#92400e' : '#dc2626' }}>{painLevel}</span>
                                </div>
                                <p style={{ fontSize:'0.8rem', fontWeight:600, color: painLevel <= 3 ? '#22c55e' : painLevel <= 6 ? '#f59e0b' : '#ef4444' }}>
                                    {painLevel === 0 ? 'No Pain' : painLevel <= 2 ? 'Minimal' : painLevel <= 4 ? 'Mild' : painLevel <= 6 ? 'Moderate' : painLevel <= 8 ? 'Severe' : 'Extreme'}
                                </p>
                            </div>
                            <div style={{ marginBottom:'1rem' }}>
                                <input type="range" min="0" max="10" step="1" value={painLevel}
                                    onChange={e => setPainLevel(parseInt(e.target.value))}
                                    style={{ width:'100%', accentColor: painLevel <= 3 ? '#22c55e' : painLevel <= 6 ? '#f59e0b' : '#ef4444', cursor:'pointer', height:6 }} />
                                <div style={{ display:'flex', justifyContent:'space-between', fontSize:'0.72rem', color:'#94a3b8', marginTop:'0.25rem' }}>
                                    <span>0 – No pain</span><span>5 – Moderate</span><span>10 – Extreme</span>
                                </div>
                            </div>
                            <div style={{ display:'flex', gap:'0.35rem', justifyContent:'center', marginBottom:'1.5rem', flexWrap:'wrap' }}>
                                {Array.from({ length: 11 }, (_, i) => (
                                    <button key={i} onClick={() => setPainLevel(i)}
                                        style={{
                                            width:34, height:34, borderRadius:'50%',
                                            border: painLevel === i ? 'none' : '1.5px solid #e2e8f0',
                                            background: painLevel === i ? (i <= 3 ? '#22c55e' : i <= 6 ? '#f59e0b' : '#ef4444') : '#f8fafc',
                                            color: painLevel === i ? '#fff' : '#64748b',
                                            fontWeight: painLevel === i ? 700 : 500,
                                            fontSize:'0.82rem', cursor:'pointer', transition:'all 0.15s', fontFamily:'inherit',
                                        }}>
                                        {i}
                                    </button>
                                ))}
                            </div>
                            <button onClick={handleSubmitPain} disabled={savingProgress}
                                style={{ width:'100%', padding:'0.9rem', background:'#0f172a', color:'#fff', border:'none', borderRadius:'10px', fontFamily:'inherit', fontSize:'0.95rem', fontWeight:700, cursor: savingProgress ? 'not-allowed' : 'pointer', opacity: savingProgress ? 0.7 : 1 }}>
                                {savingProgress ? 'Saving...' : 'Submit & Complete Exercise'}
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* ════════════════════════ BOOKING WIZARD MODAL */}
            {showWizard && (
                <div className="pat-modal-overlay" onClick={closeWizard}>
                    <div className="pat-wiz-modal" onClick={e => e.stopPropagation()}>

                        {/* ── SUCCESS SCREEN */}
                        {wizSuccess ? (
                            <>
                                <div className="pat-wiz-header" style={{ paddingBottom:'1.25rem' }}>
                                    <div>
                                        <p className="pat-wiz-step-label" style={{ color:'#22c55e' }}>BOOKING CONFIRMED</p>
                                        <h3>Appointment Booked!</h3>
                                    </div>
                                    <button className="pat-modal-close" onClick={closeWizard}>&times;</button>
                                </div>
                                <div className="pat-wiz-body">
                                    {/* Success icon */}
                                    <div style={{ textAlign:'center', marginBottom:'1.5rem' }}>
                                        <div style={{ width:72, height:72, borderRadius:'50%', background:'#dcfce7', display:'flex', alignItems:'center', justifyContent:'center', margin:'0 auto 0.75rem' }}>
                                            <i className="fas fa-check" style={{ color:'#22c55e', fontSize:'1.8rem' }}></i>
                                        </div>
                                        <p style={{ fontSize:'0.88rem', color:'#64748b' }}>Your appointment and payment have been recorded successfully.</p>
                                    </div>

                                    {/* Appointment summary */}
                                    <div style={{ background:'#f0fdf4', border:'1.5px solid #bbf7d0', borderRadius:'12px', padding:'1rem 1.1rem', marginBottom:'1rem' }}>
                                        <p style={{ fontSize:'0.72rem', fontWeight:700, color:'#166534', textTransform:'uppercase', letterSpacing:'0.05em', marginBottom:'0.75rem' }}>Appointment Details</p>
                                        <div style={{ display:'flex', flexDirection:'column', gap:'0.5rem' }}>
                                            <div style={{ display:'flex', alignItems:'center', gap:'0.75rem', fontSize:'0.85rem', color:'#334155' }}>
                                                <i className="fas fa-user-md" style={{ color:'#22c55e', width:14 }}></i>
                                                <span>Dr. {wizTherapist?.fname}</span>
                                            </div>
                                            <div style={{ display:'flex', alignItems:'center', gap:'0.75rem', fontSize:'0.85rem', color:'#334155' }}>
                                                <i className="far fa-calendar-alt" style={{ color:'#22c55e', width:14 }}></i>
                                                <span>{wizDate && new Date(wizDate + 'T00:00').toLocaleDateString('en-PH', { weekday:'long', year:'numeric', month:'long', day:'numeric' })}</span>
                                            </div>
                                            <div style={{ display:'flex', alignItems:'center', gap:'0.75rem', fontSize:'0.85rem', color:'#334155' }}>
                                                <i className="fas fa-clock" style={{ color:'#22c55e', width:14 }}></i>
                                                <span>{fmtTime12(wizTime)}</span>
                                            </div>
                                        </div>
                                    </div>

                                    {/* Payment summary */}
                                    <div style={{ background:'#fffbeb', border:'1.5px solid #fde68a', borderRadius:'12px', padding:'1rem 1.1rem' }}>
                                        <p style={{ fontSize:'0.72rem', fontWeight:700, color:'#92400e', textTransform:'uppercase', letterSpacing:'0.05em', marginBottom:'0.75rem' }}>Payment Record</p>
                                        {bookedPayment ? (
                                            <div style={{ display:'flex', flexDirection:'column', gap:'0.5rem' }}>
                                                <div style={{ display:'flex', justifyContent:'space-between', fontSize:'0.85rem' }}>
                                                    <span style={{ color:'#64748b' }}>Invoice</span>
                                                    <strong style={{ color:'#0f172a' }}>{bookedPayment.invoice_id}</strong>
                                                </div>
                                                <div style={{ display:'flex', justifyContent:'space-between', fontSize:'0.85rem' }}>
                                                    <span style={{ color:'#64748b' }}>Amount</span>
                                                    <strong style={{ color:'#0f172a' }}>₱{parseFloat(bookedPayment.amount).toFixed(2)}</strong>
                                                </div>
                                                <div style={{ display:'flex', justifyContent:'space-between', fontSize:'0.85rem' }}>
                                                    <span style={{ color:'#64748b' }}>Status</span>
                                                    <span style={{ background:'#fef3c7', color:'#b45309', padding:'0.15rem 0.65rem', borderRadius:'20px', fontSize:'0.75rem', fontWeight:700 }}>
                                                        ⏳ Unpaid
                                                    </span>
                                                </div>
                                                <div style={{ display:'flex', justifyContent:'space-between', fontSize:'0.85rem' }}>
                                                    <span style={{ color:'#64748b' }}>Method</span>
                                                    <span style={{ color:'#0f172a', textTransform:'capitalize' }}>{bookedPayment.payment_method || wizPaymentMethod}</span>
                                                </div>
                                                <div style={{ display:'flex', justifyContent:'space-between', fontSize:'0.85rem' }}>
                                                    <span style={{ color:'#64748b' }}>Due Date</span>
                                                    <span style={{ color:'#0f172a' }}>{bookedPayment.due_date || wizDate} <span style={{ fontSize:'0.72rem', color:'#94a3b8' }}>(day before appt.)</span></span>
                                                </div>
                                            </div>
                                        ) : (
                                            <p style={{ fontSize:'0.82rem', color:'#92400e' }}>Payment record could not be saved. Please contact support.</p>
                                        )}
                                    </div>

                                    {wizError && <p className="pat-wiz-error" style={{ marginTop:'0.75rem' }}>{wizError}</p>}

                                    <div style={{ display:'flex', gap:'0.75rem', marginTop:'1.5rem' }}>
                                        <button onClick={() => { closeWizard(); setActiveTab('payments'); }}
                                            style={{ flex:1, padding:'0.75rem', background:'#f1f5f9', color:'#334155', border:'1.5px solid #e2e8f0', borderRadius:'10px', fontFamily:'inherit', fontSize:'0.88rem', fontWeight:600, cursor:'pointer' }}>
                                            View Payments
                                        </button>
                                        <button onClick={closeWizard}
                                            style={{ flex:1, padding:'0.75rem', background:'#0f172a', color:'#fff', border:'none', borderRadius:'10px', fontFamily:'inherit', fontSize:'0.88rem', fontWeight:700, cursor:'pointer' }}>
                                            Done
                                        </button>
                                    </div>
                                </div>
                            </>
                        ) : (
                            <>
                                {/* Header */}
                                <div className="pat-wiz-header">
                                    <div>
                                        <p className="pat-wiz-step-label">STEP {wizStep} OF 4</p>
                                        <h3>
                                            {wizStep === 1 ? 'Select Therapist' :
                                             wizStep === 2 ? 'Select Date & Time' :
                                             wizStep === 3 ? 'Add a Note' :
                                             'Payment Summary'}
                                        </h3>
                                    </div>
                                    <button className="pat-modal-close" onClick={closeWizard}>&times;</button>
                                </div>

                                {/* Step dots */}
                                <div className="pat-wiz-dots">
                                    {[1, 2, 3, 4].map(n => (
                                        <div key={n} className={`pat-wiz-dot ${n <= wizStep ? 'active' : ''} ${n < wizStep ? 'done' : ''}`}></div>
                                    ))}
                                </div>

                                {/* ── STEP 1: Select Therapist */}
                                {wizStep === 1 && (
                                    <div className="pat-wiz-body">
                                        {assignedTherapists.length === 0 ? (
                                            <p className="pat-wiz-empty">No therapists assigned to you yet. Contact your administrator.</p>
                                        ) : (
                                            <div className="pat-wiz-therapist-list">
                                                {assignedTherapists.map(t => (
                                                    <button key={t.id} className="pat-wiz-therapist-row" onClick={() => wizSelectTherapist(t)}>
                                                        <div className="pat-wiz-ther-avatar" style={{ background: avatarColorWiz(t.fname) }}>
                                                            {(t.fname || '?').split(' ').map(n=>n[0]).join('').toUpperCase().substring(0,2)}
                                                        </div>
                                                        <div className="pat-wiz-ther-info">
                                                            <strong>Dr. {t.fname || 'Therapist'}</strong>
                                                            <span>{t.email}</span>
                                                        </div>
                                                        <i className="fas fa-chevron-right pat-wiz-arrow"></i>
                                                    </button>
                                                ))}
                                            </div>
                                        )}
                                    </div>
                                )}

                                {/* ── STEP 2: Select Date & Time */}
                                {wizStep === 2 && (
                                    <div className="pat-wiz-body">
                                        <div className="pat-wiz-selected-ther">
                                            <div className="pat-wiz-ther-avatar pat-wiz-ther-avatar-sm" style={{ background: avatarColorWiz(wizTherapist?.fname) }}>
                                                {(wizTherapist?.fname || '?').split(' ').map(n=>n[0]).join('').toUpperCase().substring(0,2)}
                                            </div>
                                            <div>
                                                <p className="pat-wiz-ther-selected-label">Selected Therapist</p>
                                                <strong>Dr. {wizTherapist?.fname || ''}</strong>
                                            </div>
                                            <button className="pat-wiz-change-btn" onClick={() => setWizStep(1)}>Change</button>
                                        </div>

                                        <div className="pat-form-group" style={{ marginTop:'1.25rem' }}>
                                            <label>Appointment Date</label>
                                            <input type="date" min={today} value={wizDate}
                                                onChange={e => wizHandleDateChange(e.target.value)} />
                                        </div>

                                        {wizDate && (
                                            <div style={{ marginTop:'1.25rem' }}>
                                                <label style={{ fontSize:'0.8rem', fontWeight:600, color:'var(--text-mid)', display:'block', marginBottom:'0.75rem' }}>
                                                    Select Time {loadingBlocked && <span style={{ fontWeight:400, color:'var(--text-muted)', fontSize:'0.75rem' }}>(checking availability…)</span>}
                                                </label>
                                                <div className="pat-wiz-time-grid">
                                                    {/* Make sure to add isBooked to the destructuring here */}
                                                    {buildTimeSlotsForDate(wizDate).map(({ slot, isPast, isBlocked, isBooked, disabled }) => (
                                                        <button key={slot}
                                                            className={`pat-wiz-time-btn ${wizTime === slot ? 'selected' : ''} ${isPast ? 'past' : ''} ${isBlocked ? 'blocked' : ''}`}
                                                            disabled={disabled}
                                                            onClick={() => !disabled && setWizTime(slot)}
                                                            title={isPast ? 'Time has passed' : isBooked ? 'Slot already booked' : isBlocked ? 'Therapist unavailable' : ''}>
                                                            {fmtTime12(slot)}
                                                            {isBlocked && <span className="pat-wiz-time-tag">{isBooked ? 'Booked' : 'Blocked'}</span>}
                                                        </button>
                                                    ))}
                                                </div>
                                            </div>
                                        )}

                                        {wizError && <p className="pat-wiz-error">{wizError}</p>}
                                        <div className="pat-wiz-footer">
                                            <button className="pat-modal-cancel" onClick={() => setWizStep(1)}>← Back</button>
                                            <button className="pat-book-wizard-btn" onClick={wizNextToNote}>Next →</button>
                                        </div>
                                    </div>
                                )}

                                {/* ── STEP 3: Note */}
                                {wizStep === 3 && (
                                    <div className="pat-wiz-body">
                                        <div className="pat-form-group">
                                            <label>Appointment Note <span style={{ fontWeight:400, color:'var(--text-muted)' }}>(optional)</span></label>
                                            <textarea rows={4} placeholder="Describe your concern or reason for the appointment…"
                                                value={wizNote} onChange={e => setWizNote(e.target.value)} />
                                        </div>
                                        {wizError && <p className="pat-wiz-error">{wizError}</p>}
                                        <div className="pat-wiz-footer">
                                            <button className="pat-modal-cancel" onClick={() => setWizStep(2)}>← Back</button>
                                            <button className="pat-book-wizard-btn" onClick={wizNextToPayment}>Next →</button>
                                        </div>
                                    </div>
                                )}

                                {/* ── STEP 4: Payment Summary & Confirm */}
                                {wizStep === 4 && (
                                    <div className="pat-wiz-body">
                                        {/* Booking summary */}
                                        <div className="pat-wiz-summary">
                                            <div className="pat-wiz-summary-row">
                                                <i className="fas fa-user-md"></i>
                                                <span>Dr. {wizTherapist?.fname || ''}</span>
                                            </div>
                                            <div className="pat-wiz-summary-row">
                                                <i className="far fa-calendar-alt"></i>
                                                <span>{new Date(wizDate + 'T00:00').toLocaleDateString('en-PH', { weekday:'long', year:'numeric', month:'long', day:'numeric' })}</span>
                                            </div>
                                            <div className="pat-wiz-summary-row">
                                                <i className="fas fa-clock"></i>
                                                <span>{fmtTime12(wizTime)}</span>
                                            </div>
                                            {wizNote && (
                                                <div className="pat-wiz-summary-row">
                                                    <i className="far fa-sticky-note"></i>
                                                    <span style={{ fontStyle:'italic', color:'#64748b' }}>{wizNote}</span>
                                                </div>
                                            )}
                                        </div>

                                        {/* Payment breakdown */}
                                        <div style={{ marginTop:'1.25rem', padding:'1.25rem', border:'1.5px solid var(--border)', borderRadius:'12px', background:'#fff' }}>
                                            <h4 style={{ fontSize:'0.88rem', fontWeight:700, color:'var(--text-dark)', marginBottom:'1rem', display:'flex', alignItems:'center', gap:'0.5rem' }}>
                                                <i className="fas fa-receipt" style={{ color:'#3b82f6' }}></i> Payment Summary
                                            </h4>

                                            {/* Payment method selector */}
                                            <div style={{ marginBottom:'1rem' }}>
                                                <label style={{ fontSize:'0.78rem', fontWeight:700, color:'var(--text-mid)', display:'block', marginBottom:'0.5rem' }}>
                                                    Payment Method
                                                </label>
                                                <div style={{ display:'flex', gap:'0.5rem', flexWrap:'wrap' }}>
                                                    {[
                                                        { value:'cash',   label:'💵 Cash'   },
                                                        { value:'paypal', label:'💳 PayPal' },
                                                    ].map(opt => (
                                                        <button key={opt.value} onClick={() => setWizPaymentMethod(opt.value)}
                                                            style={{
                                                                padding:'0.45rem 0.9rem',
                                                                borderRadius:'8px',
                                                                border: wizPaymentMethod === opt.value ? '2px solid #3b82f6' : '1.5px solid var(--border)',
                                                                background: wizPaymentMethod === opt.value ? '#dbeafe' : '#f8fafc',
                                                                color: wizPaymentMethod === opt.value ? '#1d4ed8' : 'var(--text-mid)',
                                                                fontSize:'0.8rem', fontWeight:600,
                                                                cursor:'pointer', fontFamily:'inherit',
                                                                transition:'all 0.15s',
                                                            }}>
                                                            {opt.label}
                                                        </button>
                                                    ))}
                                                </div>
                                            </div>

                                            <div style={{ display:'flex', justifyContent:'space-between', fontSize:'0.85rem', color:'var(--text-mid)', marginBottom:'0.5rem' }}>
                                                <span>Therapy Session (1 session)</span>
                                                <span>₱{APPOINTMENT_FEE.toFixed(2)}</span>
                                            </div>
                                            <div style={{ display:'flex', justifyContent:'space-between', fontSize:'0.85rem', color:'var(--text-mid)', paddingBottom:'0.75rem', borderBottom:'1px solid var(--border-light)' }}>
                                                <span>Platform Fee</span>
                                                <span style={{ color:'#22c55e' }}>₱0.00</span>
                                            </div>
                                            <div style={{ display:'flex', justifyContent:'space-between', fontSize:'1rem', color:'var(--text-dark)', fontWeight:700, paddingTop:'0.75rem' }}>
                                                <span>Total Amount</span>
                                                <span style={{ color:'#1d4ed8' }}>₱{APPOINTMENT_FEE.toFixed(2)}</span>
                                            </div>

                                            {/* Payment info callout */}
                                            {wizPaymentMethod === 'cash' ? (
                                                <div style={{ marginTop:'1rem', padding:'0.75rem', background:'#fffbeb', border:'1px solid #fde68a', borderRadius:'8px', display:'flex', gap:'0.6rem', alignItems:'flex-start' }}>
                                                    <i className="fas fa-info-circle" style={{ color:'#f59e0b', marginTop:'2px', flexShrink:0 }}></i>
                                                    <div>
                                                        <p style={{ fontSize:'0.78rem', color:'#92400e', fontWeight:600, marginBottom:'0.2rem' }}>Payment on Appointment Date</p>
                                                        <p style={{ fontSize:'0.73rem', color:'#b45309', lineHeight:1.5 }}>
                                                            A payment record of <strong>₱{APPOINTMENT_FEE.toFixed(2)}</strong> will be created with <strong>Pending</strong> status.
                                                            You can settle the balance on your appointment date or via the Payments tab.
                                                        </p>
                                                    </div>
                                                </div>
                                            ) : (
                                                <div style={{ marginTop:'1rem', padding:'0.75rem', background:'#eff6ff', border:'1px solid #bfdbfe', borderRadius:'8px', display:'flex', gap:'0.6rem', alignItems:'flex-start' }}>
                                                    <i className="fab fa-paypal" style={{ color:'#1d4ed8', marginTop:'2px', flexShrink:0 }}></i>
                                                    <div>
                                                        <p style={{ fontSize:'0.78rem', color:'#1e3a8a', fontWeight:600, marginBottom:'0.2rem' }}>Immediate Payment Required</p>
                                                        <p style={{ fontSize:'0.73rem', color:'#1e40af', lineHeight:1.5 }}>
                                                            To secure your appointment using PayPal, you must pay the total amount of <strong>₱{APPOINTMENT_FEE.toFixed(2)}</strong> now to proceed.
                                                        </p>
                                                    </div>
                                                </div>
                                            )}
                                        </div>

                                        {wizError && <p className="pat-wiz-error">{wizError}</p>}

                                        <div className="pat-wiz-footer">
                                            <button className="pat-modal-cancel" onClick={() => setWizStep(3)}>← Back</button>
                                            <button className="pat-book-wizard-btn" onClick={wizSubmit} disabled={wizSaving}
                                                style={{ opacity: wizSaving ? 0.7 : 1 }}>
                                                {wizSaving
                                                    ? <><i className="fas fa-spinner fa-spin" style={{ marginRight:'0.4rem' }}></i>Processing…</>
                                                    : wizPaymentMethod === 'cash' 
                                                        ? <><i className="fas fa-check" style={{ marginRight:'0.4rem' }}></i>Confirm & Pay Later</>
                                                        : <><i className="fab fa-paypal" style={{ marginRight:'0.4rem' }}></i>Pay with PayPal</>
                                                }
                                            </button>
                                        </div>
                                    </div>
                                )}
                            </>
                        )}
                    </div>
                </div>
            )}

            {/* ════════════════════════ VIEW APPOINTMENT MODAL */}
            {viewAppt && (
                <div className="pat-modal-overlay" onClick={() => setViewAppt(null)}>
                    <div className="pat-modal" style={{ maxWidth: 420 }} onClick={e => e.stopPropagation()}>
                        <div style={{ padding: '1.75rem' }}>
                            {/* Header: Title and Status */}
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '1.5rem' }}>
                                <h3 style={{ fontSize: '1.15rem', fontWeight: 700, color: 'var(--text-dark)' }}>
                                    {viewAppt.appointment_type || viewAppt.type || 'Therapy Session'}
                                </h3>
                                <span className={`pat-appt-badge ${
                                    viewAppt.status === 'completed' ? 'pat-appt-badge-green' :
                                    viewAppt.status === 'cancelled' ? 'pat-appt-badge-red' :
                                    viewAppt.appointment_date < today ? 'pat-appt-badge-gray' : 'pat-appt-badge-blue'
                                }`} style={{ padding: '0.35rem 0.85rem', fontSize: '0.75rem', background: viewAppt.status === 'scheduled' && viewAppt.appointment_date >= today ? '#0f172a' : undefined, color: viewAppt.status === 'scheduled' && viewAppt.appointment_date >= today ? '#fff' : undefined }}>
                                    {viewAppt.status === 'completed' ? 'Completed' :
                                     viewAppt.status === 'cancelled' ? 'Cancelled' :
                                     viewAppt.appointment_date < today ? 'Missed' : 'Scheduled'}
                                </span>
                            </div>

                            {/* Details List */}
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem', marginBottom: '2rem' }}>
                                <div style={{ display: 'flex', alignItems: 'center', gap: '0.85rem', color: 'var(--text-mid)', fontSize: '0.9rem' }}>
                                    <i className="far fa-calendar-alt" style={{ color: 'var(--primary)', fontSize: '1.2rem', width: '20px', textAlign: 'center' }}></i>
                                    <span>{new Date(viewAppt.appointment_date + 'T00:00').toLocaleDateString('en-PH', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}</span>
                                </div>
                                <div style={{ display: 'flex', alignItems: 'center', gap: '0.85rem', color: 'var(--text-mid)', fontSize: '0.9rem' }}>
                                    <i className="far fa-clock" style={{ color: 'var(--primary)', fontSize: '1.2rem', width: '20px', textAlign: 'center' }}></i>
                                    <span>{fmtTime12(viewAppt.appointment_time?.slice(0,5))} (60 minutes)</span>
                                </div>
                                <div style={{ display: 'flex', alignItems: 'center', gap: '0.85rem', color: 'var(--text-mid)', fontSize: '0.9rem' }}>
                                    <i className="far fa-user" style={{ color: 'var(--primary)', fontSize: '1.2rem', width: '20px', textAlign: 'center' }}></i>
                                    <span>{viewApptTherapist}</span>
                                </div>
                                {viewAppt.notes && (
                                    <div style={{ display: 'flex', alignItems: 'flex-start', gap: '0.85rem', color: 'var(--text-mid)', fontSize: '0.9rem' }}>
                                        <i className="far fa-sticky-note" style={{ color: 'var(--primary)', fontSize: '1.2rem', width: '20px', textAlign: 'center', marginTop: '2px' }}></i>
                                        <span style={{ fontStyle: 'italic', color: 'var(--text-gray)' }}>"{viewAppt.notes}"</span>
                                    </div>
                                )}
                            </div>

                            {/* Action Buttons */}
                            {viewAppt.status === 'scheduled' && viewAppt.appointment_date >= today ? (
                                    <div style={{ display: 'flex', gap: '0.75rem' }}>
                                        <button style={{ flex: 1, padding: '0.75rem', background: '#fff', border: '1.5px solid var(--border)', borderRadius: '8px', color: 'var(--text-dark)', fontWeight: 600, fontSize: '0.88rem', cursor: 'pointer', display: 'flex', justifyContent: 'center', alignItems: 'center', gap: '0.5rem', fontFamily: 'inherit', transition: 'background 0.15s' }} 
                                            onClick={handleOpenReschedule}>
                                            <i className="fas fa-sync-alt"></i> Reschedule
                                        </button>
                                        <button style={{ flex: 1, padding: '0.75rem', background: '#fff', border: '1.5px solid var(--border)', borderRadius: '8px', color: '#ef4444', fontWeight: 600, fontSize: '0.88rem', cursor: 'pointer', display: 'flex', justifyContent: 'center', alignItems: 'center', gap: '0.5rem', fontFamily: 'inherit', transition: 'background 0.15s' }} 
                                            onClick={() => handleCancelAppt(viewAppt)}>
                                            <i className="far fa-times-circle"></i> Cancel
                                        </button>
                                    </div>
                                ) : (
                                <button style={{ width: '100%', padding: '0.8rem', background: 'var(--bg)', border: '1.5px solid var(--border)', borderRadius: '8px', color: 'var(--text-dark)', fontWeight: 700, fontSize: '0.9rem', cursor: 'pointer', fontFamily: 'inherit' }} onClick={() => setViewAppt(null)}>
                                    Close Details
                                </button>
                            )}
                        </div>
                    </div>
                </div>
            )}

            {/* ════════════════════════ RESCHEDULE MODAL */}
            {rescheduleAppt && (
                <div className="pat-modal-overlay" onClick={() => setRescheduleAppt(null)}>
                    <div className="pat-wiz-modal" style={{ maxWidth: 450, overflow: 'visible' }} onClick={e => e.stopPropagation()}>
                        <div className="pat-wiz-header">
                            <div>
                                <p className="pat-wiz-step-label">RESCHEDULE</p>
                                <h3>Select New Date & Time</h3>
                            </div>
                            <button className="pat-modal-close" onClick={() => setRescheduleAppt(null)}>&times;</button>
                        </div>
                        <div className="pat-wiz-body" style={{ marginTop: '0.5rem' }}>
                            <div className="pat-form-group">
                                <label>New Appointment Date</label>
                                <input type="date" min={today} value={reschDate}
                                    onChange={e => reschHandleDateChange(e.target.value)} />
                            </div>

                            {reschDate && (
                                <div style={{ marginTop:'1.25rem' }}>
                                    <label style={{ fontSize:'0.8rem', fontWeight:600, color:'var(--text-mid)', display:'block', marginBottom:'0.75rem' }}>
                                        Select Time {loadingBlocked && <span style={{ fontWeight:400, color:'var(--text-muted)', fontSize:'0.75rem' }}>(checking availability…)</span>}
                                    </label>
                                    <div className="pat-wiz-time-grid">
                                        {buildTimeSlotsForDate(reschDate, rescheduleAppt.id).map(({ slot, isPast, isBlocked, isBooked, disabled }) => (
                                            <button key={slot}
                                                className={`pat-wiz-time-btn ${reschTime === slot ? 'selected' : ''} ${isPast ? 'past' : ''} ${isBlocked ? 'blocked' : ''}`}
                                                disabled={disabled}
                                                onClick={() => !disabled && setReschTime(slot)}
                                                title={isPast ? 'Time has passed' : isBooked ? 'Slot already booked' : isBlocked ? 'Therapist unavailable' : ''}>
                                                {fmtTime12(slot)}
                                                {isBlocked && <span className="pat-wiz-time-tag">{isBooked ? 'Booked' : 'Blocked'}</span>}
                                            </button>
                                        ))}
                                    </div>
                                </div>
                            )}

                            {reschError && <p className="pat-wiz-error">{reschError}</p>}

                            <div className="pat-wiz-footer">
                                <button className="pat-modal-cancel" onClick={() => setRescheduleAppt(null)}>Cancel</button>
                                <button className="pat-book-wizard-btn" onClick={handleConfirmReschedule} disabled={reschSaving}
                                    style={{ opacity: reschSaving ? 0.7 : 1 }}>
                                    {reschSaving ? <><i className="fas fa-spinner fa-spin" style={{ marginRight:'0.4rem' }}></i>Saving…</> : 'Confirm Reschedule'}
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {/* ════════════════════════ ACHIEVEMENT UNLOCKED MODAL */}
            {earnedAchievements.length > 0 && (
                <div className="pat-modal-overlay" style={{ zIndex: 400 }}>
                    <div className="pat-modal" style={{ maxWidth: 400, textAlign: 'center' }}>
                        <div style={{ padding: '2rem' }}>
                            <div style={{ fontSize: '3rem', marginBottom: '1rem' }}>🏆</div>
                            <h2 style={{ color: '#0f172a', fontWeight: 800, marginBottom: '0.5rem' }}>Achievement Unlocked!</h2>
                            <p style={{ color: '#64748b', fontSize: '0.9rem', marginBottom: '1.5rem' }}>
                                Great job! You just earned {earnedAchievements.length > 1 ? 'new badges' : 'a new badge'}.
                            </p>
                            
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem', marginBottom: '1.5rem' }}>
                                {earnedAchievements.map(achv => (
                                    <div key={achv.id} style={{ background: '#f8fafc', border: '1.5px solid #e2e8f0', borderRadius: '12px', padding: '1rem', display: 'flex', alignItems: 'center', gap: '1rem' }}>
                                        {/* Fallback to a star icon if your image_url is broken/missing */}
                                        {achv.image_url ? (
                                            <img src={achv.image_url} alt={achv.title} style={{ width: 50, height: 50, objectFit: 'contain' }} />
                                        ) : (
                                            <div style={{ width: 50, height: 50, borderRadius: '50%', background: '#fef3c7', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                                                <i className="fas fa-star" style={{ color: '#f59e0b', fontSize: '1.5rem' }}></i>
                                            </div>
                                        )}
                                        <div style={{ textAlign: 'left' }}>
                                            <strong style={{ display: 'block', color: '#0f172a', fontSize: '0.95rem' }}>{achv.title}</strong>
                                            <span style={{ color: '#64748b', fontSize: '0.8rem' }}>{achv.description}</span>
                                        </div>
                                    </div>
                                ))}
                            </div>

                            <button onClick={() => setEarnedAchievements([])}
                                style={{ width: '100%', padding: '0.9rem', background: '#3b82f6', color: '#fff', border: 'none', borderRadius: '10px', fontFamily: 'inherit', fontSize: '0.95rem', fontWeight: 700, cursor: 'pointer' }}>
                                Awesome!
                            </button>
                        </div>
                    </div>
                </div>
            )}


            {/* ════════════════════════ PAYMENT SUCCESS TOAST */}
            {payToast && (
                <div className="pat-pay-toast">
                    <div className="pat-pay-toast-icon">
                        <i className="fas fa-check-circle"></i>
                    </div>
                    <div className="pat-pay-toast-body">
                        <strong>Payment Successful!</strong>
                        <span>₱{payToast.amount} · {payToast.date}</span>
                    </div>
                    <button className="pat-pay-toast-close" onClick={() => setPayToast(null)}>
                        <i className="fas fa-times"></i>
                    </button>
                </div>
            )}


        </div>
    );
}