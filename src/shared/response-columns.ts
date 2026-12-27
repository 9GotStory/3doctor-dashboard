import { NCDS_STATUS_COLUMNS } from './ncds-stage';

/**
 * The columns of a stored row that a response may carry, in the order of the source file (ADR-0027,
 * decision 8). A column that is stored but not named here reaches no page and no download: naming it
 * is a decision of the PO, since the source may start to send personal data.
 *
 * Only the datasets whose rows are returned have a list. Responses about นับคาร์บ and the screened
 * list are built field by field. The Worker adds the unit code, and to the waiting list the names of
 * the unit and the village, from its own area data.
 */
export const RESPONSE_COLUMNS = {
  NCDS: [
    'ลำดับ',
    'คำนำหน้า',
    'ชื่อ-นามสกุล',
    'จังหวัด',
    'อำเภอ',
    'ตำบล',
    'สังกัดหน่วยบริการ',
    'กลุ่มบัญชี อสม.',
    ...NCDS_STATUS_COLUMNS,
  ],
  ELDERLY_WAIT: [
    'ลำดับ',
    'คำนำหน้า',
    'ชื่อ-นามสกุล',
    'อายุ (ปี)',
    'บ้านเลขที่',
    'หมู่ที่',
    'ตำบล',
    'อำเภอ',
    'จังหวัด',
    'อสม.รับผิดชอบ',
  ],
} as const;

export type ReturnedDataset = keyof typeof RESPONSE_COLUMNS;
