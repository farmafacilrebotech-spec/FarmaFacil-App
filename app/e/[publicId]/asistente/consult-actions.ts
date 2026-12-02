'use server';

import {
  createCustomerPharmacistConsult,
  listCustomerPharmacistConsults,
} from '@/lib/kiosk/assistant/consults/customer-portal';

export async function createCustomerPharmacistConsultAction(input: {
  publicId: string;
  message: string;
  clientRequestId: string;
}) {
  return createCustomerPharmacistConsult(input);
}

export async function listCustomerPharmacistConsultsAction(publicId: string) {
  return listCustomerPharmacistConsults(publicId);
}
