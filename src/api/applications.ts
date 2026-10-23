import { api } from '@/lib/api';

/** Haydovchi o'zi yuboradigan ro'yxatdan o'tish arizasi (ochiq endpoint,
 *  token talab qilinmaydi). Dispetcher/admin tasdiqlagach akkaunt ochiladi. */
export type ApplicationVehicleType = 'musorovoz' | 'multilift' | 'boshqa';

export interface DriverApplicationInput {
  fullName: string;
  vehicleType: ApplicationVehicleType;
  plate: string;
  techPassport: string;
  phone: string;
  password: string;
}

export interface DriverApplicationResult {
  id: string;
  status: 'pending';
}

export async function submitDriverApplication(
  input: DriverApplicationInput,
): Promise<DriverApplicationResult> {
  const res = await api.post('/driver-applications', input);
  return res.data as DriverApplicationResult;
}
