import { createParamDecorator, ExecutionContext } from '@nestjs/common';

interface AuthenticatedUser {
  userId: string;
  email: string;
}

export const ActiveUser = createParamDecorator(
  (
    property: keyof AuthenticatedUser | undefined,
    context: ExecutionContext,
  ) => {
    const request = context
      .switchToHttp()
      .getRequest<{ user: AuthenticatedUser }>();

    const user = request.user;

    return property ? user[property] : user;
  },
);
