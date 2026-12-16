'use server';

import {
  appendCustomerPharmacistConsultMessage,
  createCustomerPharmacistConsult,
  getCustomerPharmacistConsultThread,
  listCustomerPharmacistConsults,
  reopenCustomerPharmacistConsult,
  resolveCustomerPharmacistConsult,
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

export async function getCustomerPharmacistConsultThreadAction(input: {
  publicId: string;
  consultId: string;
  markRead?: boolean;
}) {
  return getCustomerPharmacistConsultThread(input);
}

export async function appendCustomerPharmacistConsultMessageAction(input: {
  publicId: string;
  consultId: string;
  message: string;
}) {
  return appendCustomerPharmacistConsultMessage(input);
}

export async function resolveCustomerPharmacistConsultAction(input: {
  publicId: string;
  consultId: string;
}) {
  return resolveCustomerPharmacistConsult(input);
}

export async function reopenCustomerPharmacistConsultAction(input: {
  publicId: string;
  consultId: string;
}) {
  return reopenCustomerPharmacistConsult(input);
}
