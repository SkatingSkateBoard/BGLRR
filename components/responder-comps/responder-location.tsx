'use client';

import { useState } from 'react';
import { createClient } from '@/utils/supabase/client';
import { useLiveLocations } from '@/app/hooks/useLiveLocation';

export default function ResponderLocationShare({ emergencyId }: { emergencyId: number }) {
  const [supabase] = useState(() => createClient());
  useLiveLocations(supabase, `emergency-${emergencyId}`, 'responder', false);
  return null;
}