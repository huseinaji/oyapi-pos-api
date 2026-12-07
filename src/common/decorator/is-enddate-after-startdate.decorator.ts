import {
  registerDecorator,
  ValidationArguments,
  ValidationOptions,
} from 'class-validator';

export function validateDateTime(
  endDateTime: string,
  args: ValidationArguments,
): boolean {
  const target = args.object as any;
  const startDateTime = target.startDateTime;

  if (!startDateTime || !endDateTime) {
    return true;
  }

  const start = new Date(startDateTime);
  const end = new Date(endDateTime);

  if (
    isNaN(start.getTime()) ||
    isNaN(end.getTime())
  ) {
    return true;
  }

  return end > start;
}

export function IsEndDateTimeAfterStartDate(
  validationOptions?: ValidationOptions,
) {
  return function (object: object, propertyName: string) {
    registerDecorator({
      name: 'isEndDateTimeAfterStartDate',
      target: object.constructor,
      propertyName,
      options: validationOptions,
      validator: {
        validate: validateDateTime,
        defaultMessage: () =>
          'endDateTime must be greater than startDateTime',
      },
    });
  };
}
