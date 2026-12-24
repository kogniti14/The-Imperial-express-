import React from 'react';
import { LoginCard } from '@/components/LoginCard';

export default function AdminLoginPage() {
  return (
    <LoginCard
      portal="admin"
      title="Council Administration"
      subtitle="Authorised access for Administrators, Examination Managers & Staff"
    />
  );
}
