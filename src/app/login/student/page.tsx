import React from 'react';
import { LoginCard } from '@/components/LoginCard';

export default function StudentLoginPage() {
  return (
    <LoginCard
      portal="student"
      title="Student Login"
      subtitle="Access Admit Cards, Practice Tests, Results, Rankings & Certificates"
    />
  );
}
