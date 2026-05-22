import React, { createContext, useContext, useState } from 'react';

const ZyntheraContext = createContext();

export const ZyntheraProvider = ({ children }) => {
    const [user, setUser] = useState(() => {
        const saved = localStorage.getItem('currentUser');
        return saved ? JSON.parse(saved) : null;
    });

    const login = (userData) => {
        const userName = userData.name || userData.fname || userData.email.split('@')[0];
        const enrichedUser = { ...userData, userName };
        localStorage.setItem('currentUser', JSON.stringify(enrichedUser));
        localStorage.setItem('userId', userData.id);
        localStorage.setItem('userRole', userData.role);
        setUser(enrichedUser);
    };

    const logout = () => {
        localStorage.clear();
        setUser(null);
        window.location.href = '/';
    };

    return (
        <ZyntheraContext.Provider value={{ user, login, logout }}>
            {children}
        </ZyntheraContext.Provider>
    );
};

export const useAuth = () => useContext(ZyntheraContext);