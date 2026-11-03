import React from 'react';
import { User } from '../types';
import VerificationFlow from '../components/VerificationFlow';

interface VerificationPageProps { user: User; }

const VerificationPage: React.FC<VerificationPageProps> = ({ user }) => {
  const nav = (page: string) => window.dispatchEvent(new CustomEvent('navigate', { detail: { page } }));
  return (
    <div className="slide-up">
      <VerificationFlow onComplete={() => nav('dashboard')} />
    </div>
  );
};

export default VerificationPage;
