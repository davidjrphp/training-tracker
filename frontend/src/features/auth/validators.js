export function validateLogin(values) {
  const errors = {};

  if (!values.identifier.trim()) {
    errors.identifier = 'Username or email is required.';
  }

  if (!values.password) {
    errors.password = 'Password is required.';
  }

  return errors;
}

export function validateForgotPassword(values) {
  const errors = {};
  const email = values.email.trim();

  if (!email) {
    errors.email = 'Email is required.';
  } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    errors.email = 'Enter a valid email address.';
  }

  return errors;
}

export function validateResetPassword(values) {
  const errors = {};

  const email = values.email.trim();
  const otp = values.otp.trim();

  if (!email) {
    errors.email = 'Email is required.';
  } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    errors.email = 'Enter a valid email address.';
  }

  if (!otp) {
    errors.otp = 'One-time password is required.';
  } else if (!/^\d{6}$/.test(otp)) {
    errors.otp = 'Enter the 6-digit one-time password.';
  }

  if (!values.password) {
    errors.password = 'Password is required.';
  } else if (values.password.length < 8) {
    errors.password = 'Password must be at least 8 characters long.';
  } else if (!/[A-Z]/.test(values.password)) {
    errors.password = 'Password must include at least one uppercase letter.';
  } else if (!/[a-z]/.test(values.password)) {
    errors.password = 'Password must include at least one lowercase letter.';
  } else if (!/[0-9]/.test(values.password)) {
    errors.password = 'Password must include at least one number.';
  }

  if (!values.passwordConfirmation) {
    errors.passwordConfirmation = 'Please confirm the new password.';
  } else if (values.password !== values.passwordConfirmation) {
    errors.passwordConfirmation = 'Password confirmation does not match.';
  }

  return errors;
}

export function validateRegistration(values) {
  const errors = {};

  if (!values.firstName.trim()) {
    errors.first_name = 'First name is required.';
  }

  if (!values.lastName.trim()) {
    errors.last_name = 'Last name is required.';
  }

  if (!values.jobTitleId) {
    errors.job_title_id = 'Select a job title.';
  }

  if (!values.organizationId) {
    errors.organization_id = 'Select an organization.';
  }

  if (!values.provinceId) {
    errors.province_id = 'Select a province.';
  }

  if (!values.districtId) {
    errors.district_id = 'Select a district.';
  }

  if (!values.facilityId) {
    errors.facility_id = 'Select a facility.';
  }

  if (!values.supervisorUserId) {
    errors.supervisor_user_id = 'Select a supervisor.';
  }

  if (!values.trainerType) {
    errors.trainer_type = 'Select the type of trainer.';
  }

  if (!values.phone.trim()) {
    errors.phone = 'Contact number is required.';
  }

  if (!values.username.trim()) {
    errors.username = 'Username is required.';
  }

  if (!values.email.trim()) {
    errors.email = 'Email is required.';
  } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.email)) {
    errors.email = 'Enter a valid email address.';
  }

  if (!values.password) {
    errors.password = 'Password is required.';
  } else if (values.password.length < 8) {
    errors.password = 'Password must be at least 8 characters long.';
  }

  if (!values.passwordConfirmation) {
    errors.password_confirmation = 'Please confirm the password.';
  } else if (values.password !== values.passwordConfirmation) {
    errors.password_confirmation = 'Password confirmation does not match.';
  }

  return errors;
}
